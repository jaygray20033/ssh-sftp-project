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

export const BLOCKED_EXECUTABLE_EXTENSIONS = new Set([
  // Windows executables & scripts
  '.exe',
  '.bat',
  '.cmd',
  '.com',
  '.msi',
  '.msp',
  '.scr',
  '.pif',
  '.vbs',
  '.vbe',
  '.wsf',
  '.wsh',
  '.ps1',
  '.psm1',
  '.psd1',
  '.hta',
  '.cpl',
  '.dll',
  '.sys',
  '.drv',
  // Unix / Linux / macOS executables & scripts
  '.sh',
  '.bash',
  '.zsh',
  '.ksh',
  '.csh',
  '.elf',
  '.bin',
  '.run',
  '.appimage',
  '.deb',
  '.rpm',
  '.so',
  '.dylib',
  '.app',
  '.dmg',
  '.pkg',
  // Java archive
  '.jar'
])

/** Returns the blocked extension (e.g. ".exe") if the filename/path is executable, otherwise null. */
export const getBlockedExtension = (filenameOrPath: string): string | null => {
  const name = basename(filenameOrPath.trim())
  // Strip trailing dots/spaces so "payload.exe." or "payload.exe " cannot bypass the check.
  const cleaned = name.replace(/[.\s]+$/, '')
  const ext = path.posix.extname(cleaned).toLowerCase()
  return ext && BLOCKED_EXECUTABLE_EXTENSIONS.has(ext) ? ext : null
}

/** Rejects filenames or target paths whose extension is in BLOCKED_EXECUTABLE_EXTENSIONS. */
export const assertAllowedFilename = (filenameOrPath: string): void => {
  const blocked = getBlockedExtension(filenameOrPath)
  if (blocked) {
    throw new BadRequestError(`Executable file extension "${blocked}" is not allowed`)
  }
}
