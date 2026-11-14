import fs from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'

import { BadRequestError, ConflictError } from '@common/errors'

import HostService from '@modules/hosts/host.service'
import SshService from '@modules/hosts/ssh.service'

import {
  formatPosixPermissions,
  getEntryTypeFromMode,
  mapSftpError,
  resolvePosixPath,
  SftpEntryType
} from './sftp-path.util'

import type { Readable } from 'node:stream'
import type { Client, SFTPWrapper, Stats } from 'ssh2'

export { mapSftpError }

export interface SftpEntry {
  name: string
  path: string
  type: SftpEntryType
  size: number
  mtime: number
  mode: number
  permissions: string
}

export interface SftpListResult {
  cwd: string
  homeDir: string
  entries: SftpEntry[]
}

export interface SftpDownloadStreamResult {
  stream: Readable
  filename: string
  size: number
  close: () => void
}

function promisifySftp(client: Client): Promise<SFTPWrapper> {
  return new Promise((resolve, reject) => {
    client.sftp((err, sftp) => {
      if (err) return reject(err)
      resolve(sftp)
    })
  })
}

function sftpRealpath(sftp: SFTPWrapper, target: string): Promise<string> {
  return new Promise((resolve, reject) => {
    sftp.realpath(target, (err, absPath) => {
      if (err) return reject(err)
      resolve(absPath)
    })
  })
}

function sftpReaddir(
  sftp: SFTPWrapper,
  dirPath: string
): Promise<Array<{ filename: string; longname: string; attrs: Stats }>> {
  return new Promise((resolve, reject) => {
    sftp.readdir(dirPath, (err, list) => {
      if (err) return reject(err)
      resolve(list)
    })
  })
}

function sftpStat(sftp: SFTPWrapper, targetPath: string): Promise<Stats> {
  return new Promise((resolve, reject) => {
    sftp.stat(targetPath, (err, stats) => {
      if (err) return reject(err)
      resolve(stats)
    })
  })
}

function sftpLstat(sftp: SFTPWrapper, targetPath: string): Promise<Stats> {
  return new Promise((resolve, reject) => {
    sftp.lstat(targetPath, (err, stats) => {
      if (err) return reject(err)
      resolve(stats)
    })
  })
}

function sftpMkdir(sftp: SFTPWrapper, dirPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    sftp.mkdir(dirPath, (err) => {
      if (err) return reject(err)
      resolve()
    })
  })
}

function sftpRename(sftp: SFTPWrapper, fromPath: string, toPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    sftp.rename(fromPath, toPath, (err) => {
      if (err) return reject(err)
      resolve()
    })
  })
}

function sftpUnlink(sftp: SFTPWrapper, filePath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    sftp.unlink(filePath, (err) => {
      if (err) return reject(err)
      resolve()
    })
  })
}

function sftpRmdir(sftp: SFTPWrapper, dirPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    sftp.rmdir(dirPath, (err) => {
      if (err) return reject(err)
      resolve()
    })
  })
}

async function removeRecursive(sftp: SFTPWrapper, targetPath: string, depth = 0): Promise<void> {
  if (depth > 32) {
    throw new BadRequestError('Maximum directory recursion depth exceeded')
  }
  const stats = await sftpLstat(sftp, targetPath)
  const entryType = getEntryTypeFromMode(stats.mode)

  if (entryType === 'directory') {
    const children = await sftpReaddir(sftp, targetPath)
    for (const child of children) {
      if (child.filename === '.' || child.filename === '..') continue
      const childPath = path.posix.join(targetPath, child.filename)
      await removeRecursive(sftp, childPath, depth + 1)
    }
    await sftpRmdir(sftp, targetPath)
  } else {
    await sftpUnlink(sftp, targetPath)
  }
}

class SftpService {
  private static async withSftp<T>(
    hostId: string,
    userId: string,
    fn: (sftp: SFTPWrapper, homeDir: string) => Promise<T>
  ): Promise<T> {
    const host = await HostService.getOwnedHost(hostId, userId)
    if (!host.hostKeyFingerprint) {
      throw new ConflictError(
        'Host key has not been verified yet (HOST_KEY_UNVERIFIED). Please test and trust the host key first.',
        [
          {
            field: 'hostKeyFingerprint',
            message: 'Host key has not been verified yet. Please test and trust the host key first.',
            code: 'HOST_KEY_UNVERIFIED'
          }
        ]
      )
    }

    let client: Client | null = null
    try {
      const conn = await SshService.connect(host)
      client = conn.client
      const sftp = await promisifySftp(client)
      const homeDir = await sftpRealpath(sftp, '.').catch(() => '/')
      const result = await fn(sftp, homeDir)
      await HostService.touchLastConnected(hostId, userId).catch(() => undefined)
      return result
    } catch (err) {
      throw mapSftpError(err)
    } finally {
      if (client) {
        try {
          client.end()
        } catch {
          // ignore cleanup error
        }
      }
    }
  }

  static async list(hostId: string, userId: string, requestedPath?: string): Promise<SftpListResult> {
    return this.withSftp(hostId, userId, async (sftp, homeDir) => {
      const targetPath = resolvePosixPath(requestedPath, homeDir)
      const rawEntries = await sftpReaddir(sftp, targetPath)

      const entries: SftpEntry[] = rawEntries
        .filter((item) => item.filename !== '.' && item.filename !== '..')
        .map((item) => {
          const mode = item.attrs.mode ?? 0
          return {
            name: item.filename,
            path: path.posix.join(targetPath, item.filename),
            type: getEntryTypeFromMode(mode),
            size: item.attrs.size ?? 0,
            mtime: (item.attrs.mtime ?? 0) * 1000,
            mode,
            permissions: formatPosixPermissions(mode)
          }
        })
        .sort((a, b) => {
          const aIsDir = a.type === 'directory' ? 0 : 1
          const bIsDir = b.type === 'directory' ? 0 : 1
          if (aIsDir !== bIsDir) return aIsDir - bIsDir
          return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
        })

      return {
        cwd: targetPath,
        homeDir,
        entries
      }
    })
  }

  static async openDownloadStream(
    hostId: string,
    userId: string,
    requestedPath: string
  ): Promise<SftpDownloadStreamResult> {
    const host = await HostService.getOwnedHost(hostId, userId)
    if (!host.hostKeyFingerprint) {
      throw new ConflictError(
        'Host key has not been verified yet (HOST_KEY_UNVERIFIED). Please test and trust the host key first.',
        [
          {
            field: 'hostKeyFingerprint',
            message: 'Host key has not been verified yet. Please test and trust the host key first.',
            code: 'HOST_KEY_UNVERIFIED'
          }
        ]
      )
    }

    let client: Client | null = null
    try {
      const conn = await SshService.connect(host)
      client = conn.client
      const sftp = await promisifySftp(client)
      const homeDir = await sftpRealpath(sftp, '.').catch(() => '/')
      const targetPath = resolvePosixPath(requestedPath, homeDir)
      const stats = await sftpStat(sftp, targetPath)

      if (getEntryTypeFromMode(stats.mode) === 'directory') {
        throw new BadRequestError('Cannot download a directory directly')
      }

      const stream = sftp.createReadStream(targetPath)
      const activeClient = client
      const close = () => {
        try {
          activeClient.end()
        } catch {
          // ignore
        }
      }

      stream.once('close', close)
      stream.once('error', close)

      return {
        stream,
        filename: path.posix.basename(targetPath) || 'download',
        size: stats.size ?? 0,
        close
      }
    } catch (err) {
      if (client) {
        try {
          client.end()
        } catch {
          // ignore
        }
      }
      throw mapSftpError(err)
    }
  }

  static async uploadFiles(
    hostId: string,
    userId: string,
    requestedDir: string | undefined,
    files: Express.Multer.File[]
  ): Promise<{ targetDir: string; uploaded: string[] }> {
    if (!files || files.length === 0) {
      throw new BadRequestError('At least one file is required for upload')
    }

    try {
      return await this.withSftp(hostId, userId, async (sftp, homeDir) => {
        const targetDir = resolvePosixPath(requestedDir, homeDir)
        const uploaded: string[] = []

        for (const file of files) {
          const safeFileName = path.posix.basename(file.originalname.replace(/\\/g, '/')).trim()
          if (!safeFileName || safeFileName === '.' || safeFileName === '..' || safeFileName.includes('\0')) {
            throw new BadRequestError('Invalid uploaded filename')
          }

          const remoteFilePath = path.posix.join(targetDir, safeFileName)
          const readStream = fs.createReadStream(file.path)
          const writeStream = sftp.createWriteStream(remoteFilePath)
          await pipeline(readStream, writeStream)
          uploaded.push(remoteFilePath)
        }

        return { targetDir, uploaded }
      })
    } finally {
      // Always clean up temporary uploaded files on disk
      await Promise.allSettled(files.map((f) => fs.promises.unlink(f.path)))
    }
  }

  static async mkdir(hostId: string, userId: string, requestedPath: string): Promise<{ path: string }> {
    return this.withSftp(hostId, userId, async (sftp, homeDir) => {
      const targetPath = resolvePosixPath(requestedPath, homeDir)
      await sftpMkdir(sftp, targetPath)
      return { path: targetPath }
    })
  }

  static async rename(
    hostId: string,
    userId: string,
    fromPath: string,
    toPath: string
  ): Promise<{ from: string; to: string }> {
    return this.withSftp(hostId, userId, async (sftp, homeDir) => {
      const resolvedFrom = resolvePosixPath(fromPath, homeDir)
      const resolvedTo = resolvePosixPath(toPath, homeDir)
      await sftpRename(sftp, resolvedFrom, resolvedTo)
      return { from: resolvedFrom, to: resolvedTo }
    })
  }

  static async remove(
    hostId: string,
    userId: string,
    requestedPath: string,
    recursive: boolean
  ): Promise<{ path: string }> {
    return this.withSftp(hostId, userId, async (sftp, homeDir) => {
      const targetPath = resolvePosixPath(requestedPath, homeDir)
      if (targetPath === '/') {
        throw new BadRequestError('Refusing to delete the root directory')
      }

      const stats = await sftpLstat(sftp, targetPath)
      const entryType = getEntryTypeFromMode(stats.mode)

      if (entryType === 'directory') {
        if (recursive) {
          await removeRecursive(sftp, targetPath)
        } else {
          await sftpRmdir(sftp, targetPath)
        }
      } else {
        await sftpUnlink(sftp, targetPath)
      }

      return { path: targetPath }
    })
  }
}

export default SftpService
