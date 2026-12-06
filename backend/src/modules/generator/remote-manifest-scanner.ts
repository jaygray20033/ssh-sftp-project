import SftpService from '@modules/sftp/sftp.service'

import type { Host } from '@entities/host.entity'

import type { Readable } from 'node:stream'

const READABLE_MANIFEST_BASENAMES = new Set([
  'package.json',
  'pnpm-workspace.yaml',
  'turbo.json',
  'composer.json',
  'requirements.txt',
  'pyproject.toml',
  '.nvmrc',
  '.node-version',
  '.python-version',
  'runtime.txt',
  'dockerfile',
  'dockerfile.prod',
  'dockerfile.production',
  'docker-compose.yml',
  'docker-compose.yaml',
  'docker-compose.prod.yml',
  'docker-compose.production.yml',
  'compose.yml',
  'compose.yaml'
])

const DIRECT_INSPECT_SUBDIRS = new Set([
  'infra',
  'deploy',
  'docker',
  'backend',
  'server',
  'api',
  'frontend',
  'client',
  'web'
])

const WORKSPACE_GROUP_DIRS = new Set(['apps', 'packages', 'services'])

const MAX_MANIFEST_SIZE = 256 * 1024

const readBounded = (stream: Readable, maxBytes = 65_536): Promise<string> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    stream.on('data', (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      if (size + buf.length > maxBytes) {
        chunks.push(buf.subarray(0, Math.max(0, maxBytes - size)))
        stream.destroy()
        resolve(Buffer.concat(chunks).toString('utf8'))
        return
      }
      chunks.push(buf)
      size += buf.length
    })
    stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    stream.on('error', reject)
  })

/**
 * Scans a remote project directory (including monorepo `apps/*`, `packages/*` and `infra/` subdirectories)
 * over SFTP to gather safe manifest files for `detectStack()`. Never reads `.env` or secret files.
 */
export async function collectRemoteStackManifests(
  host: Host,
  rootDir: string
): Promise<{ files: string[]; contents: Record<string, string> }> {
  const files: string[] = []
  const contents: Record<string, string> = {}
  const cleanRoot = rootDir.replace(/\/+$/, '')

  const maybeReadManifest = async (relPath: string, fileName: string) => {
    if (!READABLE_MANIFEST_BASENAMES.has(fileName.toLowerCase())) return
    try {
      const { stream, size } = await SftpService.openReadStream(host, `${cleanRoot}/${relPath}`)
      if (size > MAX_MANIFEST_SIZE) {
        stream.destroy()
        return
      }
      contents[relPath] = await readBounded(stream)
    } catch {
      // Ignore unreadable individual manifest
    }
  }

  const rootListed = await SftpService.list(host, cleanRoot)
  const rootEntries = rootListed.entries.filter((e) => e.name !== '.' && e.name !== '..')

  for (const entry of rootEntries) {
    files.push(entry.name)
    if (entry.type === 'file') {
      await maybeReadManifest(entry.name, entry.name)
    }
  }

  for (const entry of rootEntries) {
    if (entry.type !== 'directory') continue
    const lowerDir = entry.name.toLowerCase()

    if (DIRECT_INSPECT_SUBDIRS.has(lowerDir)) {
      try {
        const subListed = await SftpService.list(host, `${cleanRoot}/${entry.name}`)
        for (const sub of subListed.entries) {
          if (sub.name === '.' || sub.name === '..') continue
          const rel = `${entry.name}/${sub.name}`
          files.push(rel)
          if (sub.type === 'file') {
            await maybeReadManifest(rel, sub.name)
          } else if (sub.type === 'directory' && sub.name.toLowerCase() === 'scripts') {
            try {
              const scriptsListed = await SftpService.list(host, `${cleanRoot}/${rel}`)
              for (const sc of scriptsListed.entries) {
                if (sc.name !== '.' && sc.name !== '..') {
                  files.push(`${rel}/${sc.name}`)
                }
              }
            } catch {
              // Ignore scripts listing error
            }
          }
        }
      } catch {
        // Ignore subdirectory listing error
      }
    } else if (WORKSPACE_GROUP_DIRS.has(lowerDir)) {
      try {
        const groupListed = await SftpService.list(host, `${cleanRoot}/${entry.name}`)
        const pkgDirs = groupListed.entries
          .filter((e) => e.type === 'directory' && e.name !== '.' && e.name !== '..')
          .slice(0, 8)
        for (const pkgDir of pkgDirs) {
          const pkgRelDir = `${entry.name}/${pkgDir.name}`
          try {
            const innerListed = await SftpService.list(host, `${cleanRoot}/${pkgRelDir}`)
            for (const inner of innerListed.entries) {
              if (inner.name === '.' || inner.name === '..') continue
              const rel = `${pkgRelDir}/${inner.name}`
              files.push(rel)
              if (inner.type === 'file') {
                await maybeReadManifest(rel, inner.name)
              }
            }
          } catch {
            // Ignore workspace child listing error
          }
        }
      } catch {
        // Ignore workspace group listing error
      }
    }
  }

  return { files, contents }
}
