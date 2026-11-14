import path from 'node:path'

import {
  AppError,
  BadGatewayError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError
} from '@common/errors'

import { SshConnectionError } from '@modules/hosts/ssh.service'

const S_IFMT = 0o170000
const S_IFDIR = 0o040000
const S_IFREG = 0o100000
const S_IFLNK = 0o120000

// SFTP v3 status codes from ssh2-streams
const SFTP_STATUS_NO_SUCH_FILE = 2
const SFTP_STATUS_PERMISSION_DENIED = 3
const SFTP_STATUS_FAILURE = 4

export type SftpEntryType = 'directory' | 'file' | 'symlink' | 'other'

export function mapSftpError(err: unknown): AppError {
  if (err instanceof AppError) return err

  if (err instanceof SshConnectionError) {
    if (err.code === 'HOST_KEY_UNVERIFIED' || err.code === 'HOST_KEY_CHANGED') {
      return new ConflictError(err.message, [
        {
          field: 'hostKeyFingerprint',
          message: err.message,
          code: err.code
        }
      ])
    }
    return new BadGatewayError(err.message, [
      {
        field: 'ssh',
        message: err.message,
        code: err.code
      }
    ])
  }

  const sftpErr = err as { code?: number | string; message?: string }
  const msg = sftpErr?.message || 'SFTP operation failed'

  if (sftpErr?.code === SFTP_STATUS_NO_SUCH_FILE || sftpErr?.code === 'ENOENT' || /no such file/i.test(msg)) {
    return new NotFoundError('Remote file or directory not found')
  }

  if (
    sftpErr?.code === SFTP_STATUS_PERMISSION_DENIED ||
    sftpErr?.code === 'EACCES' ||
    sftpErr?.code === 'EPERM' ||
    /permission denied/i.test(msg)
  ) {
    return new ForbiddenError('Permission denied on remote host')
  }

  if (sftpErr?.code === SFTP_STATUS_FAILURE) {
    return new BadGatewayError('Remote SFTP operation failed (directory may not be empty or target already exists)')
  }

  return new BadGatewayError('Remote SFTP operation failed')
}

/**
 * Validates and normalizes a POSIX path for SFTP operations.
 * - Rejects any string containing a NUL byte (`\0`).
 * - Resolves relative paths (or empty / `.` / `~`) against `homeDir`.
 * - Normalizes `.` and `..` segments using `path.posix.normalize`.
 */
export function resolvePosixPath(inputPath: string | undefined, homeDir: string = '/'): string {
  if (inputPath !== undefined && inputPath.includes('\0')) {
    throw new BadRequestError('Path must not contain NUL bytes')
  }
  if (homeDir.includes('\0')) {
    throw new BadRequestError('Invalid home directory path')
  }

  const normalizedHome = path.posix.normalize(homeDir.startsWith('/') ? homeDir : `/${homeDir}`)
  const raw = (inputPath ?? '').trim()

  if (!raw || raw === '.' || raw === '~') {
    return normalizedHome
  }

  if (raw.startsWith('~/')) {
    return path.posix.normalize(path.posix.join(normalizedHome, raw.slice(2)))
  }

  if (raw.startsWith('/')) {
    return path.posix.normalize(raw)
  }

  return path.posix.normalize(path.posix.join(normalizedHome, raw))
}

export function getEntryTypeFromMode(mode: number): SftpEntryType {
  const kind = mode & S_IFMT
  if (kind === S_IFDIR) return 'directory'
  if (kind === S_IFLNK) return 'symlink'
  if (kind === S_IFREG) return 'file'
  return 'other'
}

export function formatPosixPermissions(mode: number): string {
  const kind = getEntryTypeFromMode(mode)
  const prefix = kind === 'directory' ? 'd' : kind === 'symlink' ? 'l' : '-'
  const chars = ['r', 'w', 'x']
  let out = prefix
  for (let shift = 6; shift >= 0; shift -= 3) {
    const bits = (mode >> shift) & 0b111
    out += bits & 0b100 ? chars[0] : '-'
    out += bits & 0b010 ? chars[1] : '-'
    out += bits & 0b001 ? chars[2] : '-'
  }
  return out
}
