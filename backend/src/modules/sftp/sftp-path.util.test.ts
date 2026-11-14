import { describe, expect, it } from 'vitest'

import { BadGatewayError, BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@common/errors'

import { computeHostKeyFingerprint, SshConnectionError } from '@modules/hosts/ssh.service'

import { formatPosixPermissions, getEntryTypeFromMode, mapSftpError, resolvePosixPath } from './sftp-path.util'

describe('sftp-path.util & sftp error mapping', () => {
  describe('resolvePosixPath', () => {
    it('returns homeDir when input is empty, dot, or tilde', () => {
      expect(resolvePosixPath('', '/home/dev')).toBe('/home/dev')
      expect(resolvePosixPath(undefined, '/home/dev')).toBe('/home/dev')
      expect(resolvePosixPath('.', '/home/dev')).toBe('/home/dev')
      expect(resolvePosixPath('~', '/home/dev')).toBe('/home/dev')
    })

    it('resolves relative paths and ~/ paths against homeDir', () => {
      expect(resolvePosixPath('logs/app.log', '/home/dev')).toBe('/home/dev/logs/app.log')
      expect(resolvePosixPath('~/projects/../notes.txt', '/home/dev')).toBe('/home/dev/notes.txt')
      expect(resolvePosixPath('../other', '/home/dev')).toBe('/home/other')
    })

    it('normalizes absolute POSIX paths and collapses traversal segments safely', () => {
      expect(resolvePosixPath('/var/log//nginx/../syslog', '/home/dev')).toBe('/var/log/syslog')
      expect(resolvePosixPath('/../../../../etc/hosts', '/home/dev')).toBe('/etc/hosts')
    })

    it('rejects paths containing NUL bytes', () => {
      expect(() => resolvePosixPath('/home/dev/file\0.txt', '/home/dev')).toThrow(BadRequestError)
      expect(() => resolvePosixPath('bad\0path', '/home/dev')).toThrow(BadRequestError)
    })
  })

  describe('getEntryTypeFromMode & formatPosixPermissions', () => {
    it('identifies directory, file, and symlink modes and formats rwx strings', () => {
      expect(getEntryTypeFromMode(0o040755)).toBe('directory')
      expect(formatPosixPermissions(0o040755)).toBe('drwxr-xr-x')

      expect(getEntryTypeFromMode(0o100644)).toBe('file')
      expect(formatPosixPermissions(0o100644)).toBe('-rw-r--r--')

      expect(getEntryTypeFromMode(0o120777)).toBe('symlink')
      expect(formatPosixPermissions(0o120777)).toBe('lrwxrwxrwx')
    })
  })

  describe('mapSftpError & computeHostKeyFingerprint', () => {
    it('maps ENOENT (2) to NotFoundError, EACCES (3) to ForbiddenError, and others to BadGatewayError', () => {
      expect(mapSftpError({ code: 2, message: 'No such file' })).toBeInstanceOf(NotFoundError)
      expect(mapSftpError({ code: 3, message: 'Permission denied' })).toBeInstanceOf(ForbiddenError)
      expect(mapSftpError({ code: 4, message: 'Failure' })).toBeInstanceOf(BadGatewayError)
      expect(mapSftpError(new SshConnectionError('HOST_KEY_UNVERIFIED', 'Unverified', 'SHA256:abc'))).toBeInstanceOf(
        ConflictError
      )
    })

    it('computes SHA256 fingerprint without base64 padding', () => {
      const fp = computeHostKeyFingerprint(Buffer.from('test-host-key-bytes'))
      expect(fp).toMatch(/^SHA256:[A-Za-z0-9+/]{43}$/)
    })
  })
})
