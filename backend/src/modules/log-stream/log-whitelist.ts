import path from 'node:path'

import env from '@common/config/env'
import { BadRequestError } from '@common/errors'
import { shellQuote } from '@common/utils/shell-quote'
import { execStream } from '@common/utils/ssh-exec-stream'

import { isValidUnitName } from '@modules/system/dto'

import type { Client } from 'ssh2'

export const isInsideAllowedDirs = (
  posixPath: string,
  allowedDirs: readonly string[] = env.LOG_ALLOWED_DIRS
): boolean => {
  if (!posixPath.startsWith('/')) return false
  for (const rawDir of allowedDirs) {
    const dir = rawDir.replace(/\/+$/, '')
    if (!dir) continue
    if (posixPath.startsWith(`${dir}/`) && posixPath.length > dir.length + 1) {
      return true
    }
  }
  return false
}

export const validateLogUnit = (unit: string): string => {
  const trimmed = unit.trim()
  if (!isValidUnitName(trimmed)) {
    throw new BadRequestError('Invalid systemd unit name')
  }
  return trimmed
}

/**
 * Validates a requested remote log file path before touching SSH:
 * - Rejects NUL bytes, control characters, relative paths, and any `..` segment.
 * - Requires the normalized POSIX path to reside strictly inside `allowedDirs`.
 */
export const validateLogFilePath = (rawPath: string, allowedDirs: readonly string[] = env.LOG_ALLOWED_DIRS): string => {
  if (!rawPath || /[\0\r\n]/.test(rawPath)) {
    throw new BadRequestError('Invalid log file path')
  }

  const trimmed = rawPath.trim()
  if (!trimmed.startsWith('/')) {
    throw new BadRequestError('Log file path must be an absolute POSIX path')
  }

  const segments = trimmed.split('/')
  if (segments.includes('..')) {
    throw new BadRequestError('Path traversal (..) is not allowed')
  }

  const normalized = path.posix.normalize(trimmed)
  if (!isInsideAllowedDirs(normalized, allowedDirs)) {
    throw new BadRequestError(`Log file must reside inside allowed directories (${allowedDirs.join(', ')})`)
  }

  return normalized
}

/**
 * Resolves symlinks on the remote server via `readlink -f` and ensures the canonical
 * target file is still inside `allowedDirs` (blocks `/var/log/evil.log -> /etc/shadow`).
 */
export const resolveAndVerifyRemoteLogFile = async (
  client: Client,
  normalizedPath: string,
  allowedDirs: readonly string[] = env.LOG_ALLOWED_DIRS
): Promise<string> => {
  const safePath = validateLogFilePath(normalizedPath, allowedDirs)
  const cmd = `readlink -f -- ${shellQuote(safePath)} 2>/dev/null`
  const result = await execStream(client, cmd, { timeoutMs: 5_000 })
  const realPath = result.stdout.trim().split(/\r?\n/)[0]?.trim() ?? ''

  if (!realPath || !realPath.startsWith('/')) {
    throw new BadRequestError('Log file could not be resolved on remote host')
  }

  if (!isInsideAllowedDirs(realPath, allowedDirs)) {
    throw new BadRequestError('Log file symlink escapes allowed directories')
  }

  return realPath
}

export const buildLogStreamCommand = (source: 'file' | 'journal', verifiedTarget: string, lines: number): string => {
  const safeLines = Math.max(1, Math.min(500, Math.trunc(lines)))
  if (source === 'journal') {
    const unit = validateLogUnit(verifiedTarget)
    return `journalctl -u ${shellQuote(unit)} -n ${safeLines} -f --no-pager`
  }
  return `tail -n ${safeLines} -f -- ${shellQuote(verifiedTarget)}`
}

/** Pure per-second line rate limiter used by `LogStreamSession` and unit tests. */
export class LineRateLimiter {
  private windowSec = -1
  private sentInWindow = 0
  private droppedInWindow = 0

  constructor(private readonly maxLinesPerSec: number) {}

  accept(nowMs = Date.now()): { allow: boolean; flushedDropped: number } {
    const currentSec = Math.floor(nowMs / 1000)
    let flushedDropped = 0
    if (currentSec !== this.windowSec) {
      flushedDropped = this.droppedInWindow
      this.windowSec = currentSec
      this.sentInWindow = 0
      this.droppedInWindow = 0
    }

    if (this.sentInWindow >= this.maxLinesPerSec) {
      this.droppedInWindow += 1
      return { allow: false, flushedDropped }
    }

    this.sentInWindow += 1
    return { allow: true, flushedDropped }
  }
}
