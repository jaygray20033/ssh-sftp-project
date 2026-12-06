import { BadRequestError, NotFoundError } from '@common/errors'
import { execStream } from '@common/utils/ssh-exec-stream'

import HostRepository from '@modules/hosts/host.repository'
import SshService from '@modules/hosts/ssh.service'

export interface HostBaseDirCandidate {
  path: string
  role: 'backend' | 'frontend' | 'mixed'
  projectCount: number
  sampleProjects: string[]
  mountPoint: string
  freeGb: number | null
}

export interface HostLayoutInspection {
  hostId: string
  recommendedBackendBase: string
  recommendedFrontendBase: string
  isSplitFeBeConvention: boolean
  candidates: HostBaseDirCandidate[]
  existingProjectPaths: string[]
  detectedSummary: string
}

const IGNORED_CHILD_NAMES = new Set([
  'html',
  'cgi-bin',
  'error',
  'icons',
  'default',
  'certbot',
  '.well-known',
  'logs',
  'shared',
  'releases',
  'repo',
  'source-repo'
])

const SYSTEM_NGINX_ROOTS = new Set(['/usr/share/nginx/html', '/var/www/html', '/etc/nginx/html', '/var/lib/nginx/html'])

const STRIP_APP_SUFFIX_REGEX =
  /\/(?:current|releases\/[^/]+|apps\/[^/]+\/dist|apps\/[^/]+|dist|build|public|out|html)\/?$/i

export const buildHostLayoutProbeScript = (): string =>
  [
    'export PATH="/usr/local/bin:$HOME/.local/bin:$PATH"',
    'for n in "$HOME"/.nvm/versions/node/*/bin /root/.nvm/versions/node/*/bin; do [ -d "$n" ] && PATH="$n:$PATH"; done',
    'df -Pk 2>/dev/null | awk \'NR>1 && $6 ~ "^/" { print "DF|" $6 "|" $4 }\'',
    'for d in /storage/data/backend /storage/data/frontend /storage/data/web /storage/backend /storage/frontend /storage/www /data/backend /data/frontend /data/www /var/www/backend /var/www/frontend /var/www /srv/www /opt/apps /www/wwwroot; do',
    '  if [ -d "$d" ]; then',
    '    echo "BASE|$d"',
    '    for c in "$d"/*; do',
    '      [ -d "$c" ] || continue',
    '      bn=$(basename "$c")',
    '      echo "CHILD|$d|$bn"',
    '    done | head -n 40',
    '  fi',
    'done',
    'if command -v pm2 >/dev/null 2>&1 && command -v node >/dev/null 2>&1; then',
    '  pm2 jlist 2>/dev/null | node -e \'let d="";process.stdin.on("data",c=>d+=c);process.stdin.on("end",()=>{const i=d.indexOf("[");if(i<0)return;try{for(const p of JSON.parse(d.slice(i))){const w=p&&p.pm2_env&&p.pm2_env.pm_cwd||"";const n=p&&p.name||"";if(w.startsWith("/"))console.log("PM2|"+n+"|"+w)}}catch{}})\' 2>/dev/null || true',
    'fi',
    'for nf in /etc/nginx/conf.d/*.conf /etc/nginx/sites-enabled/* /www/server/panel/vhost/nginx/*.conf; do',
    '  [ -f "$nf" ] || continue',
    '  awk \'$1 == "root" { gsub(/;/, "", $2); if ($2 ~ "^/") print "NGINX|" $2 }\' "$nf" 2>/dev/null || true',
    'done'
  ].join('\n')

const normalizeProjectPath = (
  rawPath: string
): { baseDir: string; projectSlug: string; fullProjectPath: string } | null => {
  let clean = rawPath.trim().replace(/\/+$/, '')
  if (!clean.startsWith('/') || clean.startsWith('/root') || clean.startsWith('/etc') || clean.startsWith('/usr')) {
    return null
  }
  // Iteratively strip trailing deployment/build subpaths (/current, /dist, /apps/web/dist, etc.)
  for (let i = 0; i < 2; i++) {
    clean = clean.replace(STRIP_APP_SUFFIX_REGEX, '')
  }
  const idx = clean.lastIndexOf('/')
  if (idx <= 0) return null
  const baseDir = clean.slice(0, idx)
  const projectSlug = clean.slice(idx + 1)
  if (!baseDir || !projectSlug || IGNORED_CHILD_NAMES.has(projectSlug.toLowerCase())) return null
  return { baseDir, projectSlug, fullProjectPath: `${baseDir}/${projectSlug}` }
}

const classifySignalByName = (nameOrPath: string): 'be' | 'fe' | 'neutral' => {
  const lower = nameOrPath.toLowerCase()
  if (/(?:^|[-_/])(?:fe|frontend|web|website|client|landing)(?:$|[-_/])/.test(lower)) return 'fe'
  if (/(?:^|[-_/])(?:be|backend|api|server|worker|service)(?:$|[-_/])/.test(lower)) return 'be'
  return 'neutral'
}

interface BaseStats {
  path: string
  beScore: number
  feScore: number
  projects: Set<string>
}

export const parseHostLayoutOutput = (hostId: string, stdout: string): HostLayoutInspection => {
  const mounts: Array<{ mountPoint: string; freeGb: number }> = []
  const statsByBase = new Map<string, BaseStats>()
  const existingProjectPaths = new Set<string>()

  const getOrCreateBase = (basePath: string): BaseStats => {
    const clean = basePath.replace(/\/+$/, '')
    let entry = statsByBase.get(clean)
    if (!entry) {
      entry = { path: clean, beScore: 0, feScore: 0, projects: new Set() }
      // Seed directory-name convention priors
      const lower = clean.toLowerCase()
      if (/\/(?:backend|backends|api|server)$/.test(lower)) entry.beScore += 5
      if (/\/(?:frontend|frontends|fe|web|wwwroot)$/.test(lower)) entry.feScore += 5
      statsByBase.set(clean, entry)
    }
    return entry
  }

  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue

    if (line.startsWith('DF|')) {
      const [, mp, availKbStr] = line.split('|')
      const availKb = Number(availKbStr)
      if (mp && Number.isFinite(availKb)) {
        mounts.push({
          mountPoint: mp,
          freeGb: Math.round((availKb / (1024 * 1024)) * 10) / 10
        })
      }
      continue
    }

    if (line.startsWith('BASE|')) {
      const baseDir = line.slice(5).trim()
      if (baseDir.startsWith('/') && !baseDir.startsWith('/root')) {
        getOrCreateBase(baseDir)
      }
      continue
    }

    if (line.startsWith('CHILD|')) {
      const parts = line.split('|')
      const baseDir = parts[1]?.trim()
      const childName = parts[2]?.trim()
      if (!baseDir || !childName || IGNORED_CHILD_NAMES.has(childName.toLowerCase())) continue
      const b = getOrCreateBase(baseDir)
      b.projects.add(childName)
      existingProjectPaths.add(`${baseDir.replace(/\/+$/, '')}/${childName}`)
      const sig = classifySignalByName(`${baseDir}/${childName}`)
      if (sig === 'be') b.beScore += 1
      else if (sig === 'fe') b.feScore += 1
      continue
    }

    if (line.startsWith('PM2|')) {
      const parts = line.split('|')
      const appName = parts[1]?.trim() || ''
      const cwd = parts.slice(2).join('|').trim()
      const norm = normalizeProjectPath(cwd)
      if (!norm) continue
      const b = getOrCreateBase(norm.baseDir)
      b.projects.add(norm.projectSlug)
      existingProjectPaths.add(norm.fullProjectPath)
      const sig = classifySignalByName(`${appName} ${norm.baseDir}/${norm.projectSlug}`)
      if (sig === 'fe') b.feScore += 2
      else b.beScore += 3 // PM2 processes default strongly toward backend/SSR services
      continue
    }

    if (line.startsWith('NGINX|')) {
      const rootDir = line.slice(6).trim().replace(/\/+$/, '')
      if (!rootDir || SYSTEM_NGINX_ROOTS.has(rootDir)) continue
      const norm = normalizeProjectPath(rootDir)
      if (!norm) continue
      const b = getOrCreateBase(norm.baseDir)
      b.projects.add(norm.projectSlug)
      existingProjectPaths.add(norm.fullProjectPath)
      b.feScore += 4 // Nginx static `root` strongly indicates frontend directory convention
    }
  }

  // Ensure /var/www fallback exists if nothing was discovered
  if (statsByBase.size === 0) {
    getOrCreateBase('/var/www')
  }

  const resolveMount = (dirPath: string): { mountPoint: string; freeGb: number | null } => {
    let best: { mountPoint: string; freeGb: number } | null = null
    for (const m of mounts) {
      const matches = m.mountPoint === '/' || dirPath === m.mountPoint || dirPath.startsWith(`${m.mountPoint}/`)
      if (matches && (!best || m.mountPoint.length > best.mountPoint.length)) {
        best = m
      }
    }
    return best ? { mountPoint: best.mountPoint, freeGb: best.freeGb } : { mountPoint: '/', freeGb: null }
  }

  const candidates: HostBaseDirCandidate[] = [...statsByBase.values()]
    .map((s) => {
      let role: 'backend' | 'frontend' | 'mixed' = 'mixed'
      if (s.beScore >= s.feScore + 2 && s.beScore > 0) role = 'backend'
      else if (s.feScore >= s.beScore + 2 && s.feScore > 0) role = 'frontend'
      else if (s.path === '/var/www' && statsByBase.size > 1) role = 'frontend'

      const mount = resolveMount(s.path)
      return {
        path: s.path,
        role,
        projectCount: s.projects.size,
        sampleProjects: [...s.projects].sort().slice(0, 4),
        mountPoint: mount.mountPoint,
        freeGb: mount.freeGb
      }
    })
    .sort((a, b) => b.projectCount - a.projectCount || a.path.localeCompare(b.path))

  const backendBest =
    [...statsByBase.values()]
      .filter((s) => s.beScore > 0 || s.projects.size > 0)
      .sort((a, b) => b.beScore * 2 + b.projects.size - (a.beScore * 2 + a.projects.size))[0]?.path ??
    candidates[0]?.path ??
    '/var/www'

  const frontendBest =
    [...statsByBase.values()]
      .filter((s) => s.feScore > 0 || s.path === '/var/www')
      .sort((a, b) => b.feScore * 2 + b.projects.size - (a.feScore * 2 + a.projects.size))[0]?.path ??
    (statsByBase.has('/var/www') ? '/var/www' : backendBest)

  const isSplitFeBeConvention = backendBest !== frontendBest
  const beCand = candidates.find((c) => c.path === backendBest)
  const feCand = candidates.find((c) => c.path === frontendBest)

  const detectedSummary = isSplitFeBeConvention
    ? `Phát hiện VPS tách riêng Backend tại ${backendBest} (${beCand?.projectCount ?? 0} dự án) và Frontend tại ${frontendBest} (${feCand?.projectCount ?? 0} dự án)`
    : `Phát hiện VPS đặt chung các dự án tại ${backendBest} (${beCand?.projectCount ?? 0} dự án hiện có)`

  return {
    hostId,
    recommendedBackendBase: backendBest,
    recommendedFrontendBase: frontendBest,
    isSplitFeBeConvention,
    candidates,
    existingProjectPaths: [...existingProjectPaths].sort(),
    detectedSummary
  }
}

class HostLayoutInspector {
  static async inspect(userId: string, hostId: string): Promise<HostLayoutInspection> {
    const host = await HostRepository.findByIdAndUserId(hostId, userId)
    if (!host) throw new NotFoundError('Host not found')
    if (!host.hostKeyFingerprint) {
      throw new BadRequestError('Host SSH key is not verified yet. Run connection test first.')
    }

    const client = await SshService.connect(host)
    try {
      const res = await execStream(client, buildHostLayoutProbeScript(), { timeoutMs: 12_000 })
      return parseHostLayoutOutput(host.id, res.stdout)
    } finally {
      client.removeAllListeners()
      client.on('error', () => {})
      client.end()
    }
  }
}

export default HostLayoutInspector
