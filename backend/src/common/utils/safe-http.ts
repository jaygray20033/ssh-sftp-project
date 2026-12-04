import http from 'node:http'
import https from 'node:https'
import net from 'node:net'

import { BadRequestError } from '@common/errors'

import { assertHostAllowed, resolveAllowedHostIp } from './network-guard'

import type { TLSSocket } from 'node:tls'

export interface SafeHttpRequestOptions {
  url: string
  method?: 'GET' | 'POST'
  headers?: Record<string, string>
  body?: string
  timeoutMs?: number
}

export interface SafeHttpResponse {
  statusCode: number
  responseMs: number
  sslExpiresAt: Date | null
  body: string
}

const MAX_RESPONSE_BYTES = 16 * 1024

export const parseSafeHttpUrl = (rawUrl: string): URL => {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new BadRequestError('Invalid URL')
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new BadRequestError('Only http:// and https:// URLs are allowed')
  }

  if (parsed.username || parsed.password) {
    throw new BadRequestError('Credentials inside URLs are not allowed')
  }

  return parsed
}

export const assertSafeHttpUrl = async (rawUrl: string): Promise<URL> => {
  const parsed = parseSafeHttpUrl(rawUrl)
  await assertHostAllowed(parsed.hostname)
  return parsed
}

/**
 * Performs an HTTP(S) request after resolving the target hostname through the SSRF guard
 * and pinning the TCP connection to that resolved IP (prevents DNS rebinding).
 * Redirects are NOT followed automatically so a public host cannot 302 to 169.254.169.254.
 */
export const safeHttpRequest = async (options: SafeHttpRequestOptions): Promise<SafeHttpResponse> => {
  const { url, method = 'GET', headers = {}, body, timeoutMs = 5_000 } = options
  const parsed = parseSafeHttpUrl(url)
  const resolvedIp = await resolveAllowedHostIp(parsed.hostname)
  const family = net.isIP(resolvedIp) === 6 ? 6 : 4
  const isHttps = parsed.protocol === 'https:'

  const startedAt = Date.now()

  return new Promise<SafeHttpResponse>((resolve, reject) => {
    let settled = false
    const done = (err: Error | null, result?: SafeHttpResponse) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (err) reject(err)
      else if (result) resolve(result)
    }

    const requestHeaders: Record<string, string> = {
      'user-agent': 'ShellDeck-Monitor/1.0',
      ...headers
    }
    if (body !== undefined && requestHeaders['content-length'] === undefined) {
      requestHeaders['content-length'] = String(Buffer.byteLength(body, 'utf8'))
    }

    const reqOptions: https.RequestOptions = {
      protocol: parsed.protocol,
      hostname: parsed.hostname,
      port: parsed.port ? Number(parsed.port) : isHttps ? 443 : 80,
      path: `${parsed.pathname}${parsed.search}`,
      method,
      headers: requestHeaders,
      ...(isHttps && net.isIP(parsed.hostname) === 0 ? { servername: parsed.hostname } : {}),
      lookup: (_hostname, _lookupOpts, callback) => {
        callback(null, resolvedIp, family)
      }
    }

    const transport = isHttps ? https : http
    const req = transport.request(reqOptions, (res) => {
      let sslExpiresAt: Date | null = null
      if (isHttps) {
        const tlsSocket = res.socket as TLSSocket
        if (typeof tlsSocket.getPeerCertificate === 'function') {
          const cert = tlsSocket.getPeerCertificate()
          if (cert && cert.valid_to) {
            const expiry = new Date(cert.valid_to)
            if (!Number.isNaN(expiry.getTime())) sslExpiresAt = expiry
          }
        }
      }

      let collected = ''
      let bytes = 0

      res.on('data', (chunk: Buffer) => {
        if (bytes < MAX_RESPONSE_BYTES) {
          const slice = chunk.subarray(0, MAX_RESPONSE_BYTES - bytes)
          collected += slice.toString('utf8')
        }
        bytes += chunk.length
        if (bytes >= MAX_RESPONSE_BYTES) {
          res.destroy()
        }
      })

      const finalize = () => {
        done(null, {
          statusCode: res.statusCode ?? 0,
          responseMs: Date.now() - startedAt,
          sslExpiresAt,
          body: collected
        })
      }

      res.on('end', finalize)
      res.on('close', finalize)
      res.on('error', (err) => done(err))
    })

    const timer = setTimeout(() => {
      req.destroy(new Error(`Request timed out after ${timeoutMs}ms`))
    }, timeoutMs)
    timer.unref()

    req.on('error', (err) => done(err))

    if (body !== undefined) {
      req.write(body)
    }
    req.end()
  })
}
