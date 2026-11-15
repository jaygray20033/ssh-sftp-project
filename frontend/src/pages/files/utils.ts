import type { SftpEntry } from '@lib/types'

// SFTP paths: '' = SSH home, '/x/y' = absolute filesystem path (WinSCP-style).
// Access rights are enforced by the SSH server for the logged-in user.

export function fullPath(dir: string, name: string): string {
  if (dir.startsWith('/')) return dir === '/' ? `/${name}` : `${dir}/${name}`
  return dir ? `${dir}/${name}` : name
}

// Parent of the current dir; '' and '/' are the top.
export function parentDir(dir: string): string {
  if (dir === '/') return '/'
  if (!dir) return ''
  const cut = dir.lastIndexOf('/')
  if (cut <= 0) return dir.startsWith('/') ? '/' : ''
  return dir.slice(0, cut)
}

export function isRootMode(dir: string): boolean {
  return dir.startsWith('/')
}

// B08 throws 400 with this prefix before the host key is trusted.
export function isHostKeyError(error: unknown): boolean {
  return error instanceof Error && error.message.includes('HOST_KEY_UNVERIFIED')
}

// Drag payload: a remote table row carries this so the local panel can tell a
// remote -> local download drag apart from OS files dropped from Explorer.
export const REMOTE_DRAG_TYPE = 'application/x-shelldeck-remote-file'
export type RemoteDragPayload = { path: string; name: string }

export const MAX_EDIT_SIZE = 1024 * 1024

const TEXT_EXTENSIONS =
  /\.(txt|md|markdown|log|json|ya?ml|toml|ini|cfg|conf|env|csv|tsv|xml|html?|css|scss|sh|bash|zsh|py|rb|js|mjs|cjs|jsx|ts|tsx|go|rs|c|h|cpp|hpp|java|sql|php|lua|vim)$/i

// P2 editor: only small plain-text candidates open in the textarea.
export function isProbablyText(entry: SftpEntry): boolean {
  if (entry.type !== 'file' || entry.size >= MAX_EDIT_SIZE) return false
  // Files without an extension (README, Makefile) are usually text too.
  return TEXT_EXTENSIONS.test(entry.name) || !entry.name.includes('.')
}
