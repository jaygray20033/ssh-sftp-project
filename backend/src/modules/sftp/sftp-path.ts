import path from 'node:path'

import { BadRequestError } from '@common/errors'

/**
 * Normalize an SFTP path.
 * - Absolute paths ("/var/www") browse the whole filesystem, like WinSCP.
 * - Relative paths are relative to the SSH user's home: "" and "." mean home,
 *   ".." moves up but must never escape above it.
 * Access rights are enforced by the SSH server itself for the logged-in user.
 */
export const normalizeSftpPath = (raw: string | undefined): string => {
  if (raw === undefined || raw.trim() === '') return '.'

  if (raw.includes('\0')) throw new BadRequestError('Invalid path')

  // Absolute: normalize collapses "//var//www" and "/a/../.." into a clean path.
  if (path.posix.isAbsolute(raw)) return path.posix.normalize(raw)

  const normalized = path.posix.normalize(raw)
  // normalize('..') === '..' and normalize('a/../../b') starts with '..'.
  if (normalized === '..' || normalized.startsWith('../')) {
    throw new BadRequestError('Path escapes the home directory')
  }

  return normalized
}

/** Last segment of a normalized path ('.' stays '.'). */
export const basename = (normalized: string): string => {
  if (normalized === '.') return '.'
  const name = path.posix.basename(normalized)
  return name === '' ? '/' : name
}
