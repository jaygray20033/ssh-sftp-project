import crypto from 'node:crypto'

import NodeCache from 'node-cache'
import { Client, ConnectConfig } from 'ssh2'

import { AuthType } from '@common/constants/host.constant'
import { CryptoService } from '@common/services'
import { assertHostAllowed } from '@common/utils/network-guard'

import type { Host } from '@entities/host.entity'

export type SshErrorCode = 'AUTH_FAILED' | 'TIMEOUT' | 'REFUSED' | 'HOST_KEY_CHANGED' | 'HOST_KEY_UNVERIFIED'

export class SshConnectionError extends Error {
  constructor(
    public readonly code: SshErrorCode,
    message: string,
    public readonly fingerprint: string | null = null
  ) {
    super(message)
    this.name = 'SshConnectionError'
  }
}

export interface TestHostResult {
  ok: boolean
  code: 'OK' | SshErrorCode
  fingerprint: string | null
  latencyMs: number
  message?: string
}

const READY_TIMEOUT_MS = 10_000
const KEEPALIVE_INTERVAL_MS = 15_000

// Stores the most recently seen fingerprint per (userId, hostId) for 10 minutes
// so trust-host-key only accepts a fingerprint that was actually observed or matches.
const seenFingerprintCache = new NodeCache({ stdTTL: 600, checkperiod: 120 })

export function computeHostKeyFingerprint(key: Buffer | string): string {
  const buf = Buffer.isBuffer(key) ? key : Buffer.from(key, 'hex')
  const b64 = crypto.createHash('sha256').update(buf).digest('base64').replace(/=+$/, '')
  return `SHA256:${b64}`
}

function classifySshError(
  err: Error & { level?: string; code?: string },
  fingerprint: string | null
): SshConnectionError {
  if (err instanceof SshConnectionError) return err

  const msg = err.message || ''
  if (
    err.level === 'client-authentication' ||
    /authentication|all configured authentication methods failed/i.test(msg)
  ) {
    return new SshConnectionError(
      'AUTH_FAILED',
      'SSH authentication failed (invalid username, password, or key)',
      fingerprint
    )
  }
  if (err.level === 'client-timeout' || err.code === 'ETIMEDOUT' || /timed out|timeout/i.test(msg)) {
    return new SshConnectionError('TIMEOUT', 'SSH connection timed out', fingerprint)
  }
  if (
    err.code === 'ECONNREFUSED' ||
    err.code === 'EHOSTUNREACH' ||
    err.code === 'ENETUNREACH' ||
    err.code === 'ECONNRESET'
  ) {
    return new SshConnectionError('REFUSED', `Connection refused or host unreachable (${err.code})`, fingerprint)
  }
  if (/decrypt|bad passphrase|unsupported key|cannot parse privateKey/i.test(msg)) {
    return new SshConnectionError('AUTH_FAILED', 'Invalid private key or passphrase', fingerprint)
  }
  return new SshConnectionError('REFUSED', 'Unable to establish SSH connection to target host', fingerprint)
}

class SshService {
  static getSeenFingerprint(userId: string, hostId: string): string | undefined {
    return seenFingerprintCache.get<string>(`${userId}:${hostId}`)
  }

  static recordSeenFingerprint(userId: string, hostId: string, fingerprint: string): void {
    seenFingerprintCache.set(`${userId}:${hostId}`, fingerprint)
  }

  /**
   * Opens an authenticated `ssh2.Client` to `host`.
   * - Validates the target against SSRF rules right before connecting and connects to the resolved IP.
   * - Decrypts credentials in memory only for the `connect()` call.
   * - Enforces host key fingerprint verification (`HOST_KEY_UNVERIFIED` or `HOST_KEY_CHANGED`).
   */
  static async connect(host: Host): Promise<{ client: Client; fingerprint: string }> {
    const resolved = await assertHostAllowed(host.hostname)

    let secret: string
    let passphrase: string | undefined
    try {
      secret = CryptoService.decrypt(host.encryptedSecret)
      if (host.authType === AuthType.PRIVATE_KEY && host.encryptedPassphrase) {
        passphrase = CryptoService.decrypt(host.encryptedPassphrase)
      }
    } catch {
      throw new SshConnectionError('AUTH_FAILED', 'Stored host credentials could not be decrypted')
    }

    return new Promise((resolve, reject) => {
      const client = new Client()
      let seenFingerprint: string | null = null
      let verifierError: SshConnectionError | null = null
      let settled = false

      const finishReject = (error: SshConnectionError) => {
        if (settled) return
        settled = true
        try {
          client.end()
          client.destroy()
        } catch {
          // ignore cleanup error
        }
        reject(error)
      }

      const config: ConnectConfig = {
        host: resolved.address,
        port: host.port,
        username: host.username,
        readyTimeout: READY_TIMEOUT_MS,
        keepaliveInterval: KEEPALIVE_INTERVAL_MS,
        keepaliveCountMax: 3,
        hostVerifier: (key: Buffer | string) => {
          seenFingerprint = computeHostKeyFingerprint(key)
          SshService.recordSeenFingerprint(host.userId, host.id, seenFingerprint)

          if (!host.hostKeyFingerprint) {
            verifierError = new SshConnectionError(
              'HOST_KEY_UNVERIFIED',
              'Host key has not been verified yet. Please verify and trust the host key fingerprint first.',
              seenFingerprint
            )
            return false
          }

          if (host.hostKeyFingerprint !== seenFingerprint) {
            verifierError = new SshConnectionError(
              'HOST_KEY_CHANGED',
              'Remote host key fingerprint does not match the trusted fingerprint!',
              seenFingerprint
            )
            return false
          }

          return true
        }
      }

      if (host.authType === AuthType.PASSWORD) {
        config.password = secret
      } else {
        config.privateKey = secret
        if (passphrase) config.passphrase = passphrase
      }

      client.once('ready', () => {
        if (settled) return
        settled = true
        resolve({ client, fingerprint: seenFingerprint ?? host.hostKeyFingerprint ?? '' })
      })

      client.once('error', (err: Error & { level?: string; code?: string }) => {
        if (verifierError) {
          return finishReject(verifierError)
        }
        return finishReject(classifySshError(err, seenFingerprint))
      })

      client.once('close', () => {
        if (!settled) {
          finishReject(
            verifierError ?? new SshConnectionError('REFUSED', 'SSH connection closed unexpectedly', seenFingerprint)
          )
        }
      })

      try {
        client.connect(config)
      } catch (err) {
        finishReject(classifySshError(err as Error, seenFingerprint))
      } finally {
        // Clear plaintext references as soon as connect() has read them
        secret = ''
        passphrase = undefined
      }
    })
  }

  /**
   * Tests SSH connectivity to `host` and runs `echo ok` when the host key is trusted.
   * Never throws on SSH-level errors; instead returns a structured `TestHostResult`.
   */
  static async testConnection(host: Host): Promise<TestHostResult> {
    const startedAt = Date.now()
    let client: Client | null = null
    try {
      const conn = await this.connect(host)
      client = conn.client

      await new Promise<void>((resolve, reject) => {
        client!.exec('echo ok', (err, stream) => {
          if (err) return reject(err)
          stream.on('data', () => {
            // consume stdout
          })
          stream.stderr.on('data', () => {
            // consume stderr
          })
          stream.once('close', () => resolve())
          stream.once('error', reject)
        })
      })

      return {
        ok: true,
        code: 'OK',
        fingerprint: conn.fingerprint,
        latencyMs: Date.now() - startedAt
      }
    } catch (err) {
      if (err instanceof SshConnectionError) {
        return {
          ok: false,
          code: err.code,
          fingerprint: err.fingerprint,
          latencyMs: Date.now() - startedAt,
          message: err.message
        }
      }
      throw err
    } finally {
      if (client) {
        try {
          client.end()
        } catch {
          // ignore
        }
      }
    }
  }
}

export default SshService
