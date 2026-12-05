import http from 'node:http'
import https from 'node:https'
import net from 'node:net'

import { BadRequestError } from '@common/errors'

import { assertHostAllowed, resolveAllowedHostAddresses } from './network-guard'

import type { TLSSocket } from 'node:tls'

export interface SafeHttpRequestOptions {
  url: string
  method?: 'GET' | 'POST'
  headers?: Record<string, string>
  body?: string
  timeoutMs?: number
  maxRedirects?: number
}

export interface SafeHttpResponse {
  statusCode: number
  responseMs: number
  sslExpiresAt: Date | null
  body: string
}

const MAX_RESPONSE_BYTES = 16 * 1024
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])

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

const executeSingleHop = async (options: {
  url: string
  method: 'GET' | 'POST'
  headers: Record<string, string>
  body?: string
  timeoutMs: number
}): Promise<SafeHttpResponse & { location: string | null }> => {
  const { url, method, headers, body, timeoutMs } = options
  const parsed = parseSafeHttpUrl(url)
  const allowedAddresses = await resolveAllowedHostAddresses(parsed.hostname)
  const isHttps = parsed.protocol === 'https:'
  const startedAt = Date.now()

  return new Promise((resolve, reject) => {
    let settled = false
    const done = (err: Error | null, result?: SafeHttpResponse & { location: string | null }) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (err) reject(err)
      else if (result) resolve(result)
    }

    const requestHeaders: Record<string, string> = {
      'user-agent': 'ShellDeck-Monitor/1.0',
      accept: '*/*',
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
      // Node 20+/22 passes `{ all: true }` when happy-eyeballs (`autoSelectFamily`) is active,
      // expecting an array of `{ address, family }` objects rather than a bare IP string.
      lookup: (_hostname, lookupOpts, callback) => {
        if (typeof lookupOpts === 'object' && lookupOpts !== null && lookupOpts.all) {
          callback(null, allowedAddresses)
          return
        }
        callback(null, allowedAddresses[0].address, allowedAddresses[0].family)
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

      const rawLocation = res.headers.location
      const location = typeof rawLocation === 'string' && rawLocation.trim() ? rawLocation.trim() : null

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
          body: collected,
          location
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

/**
 * Performs an HTTP(S) request after resolving each hop through the SSRF guard
 * and pinning the TCP connection to the resolved IP (prevents DNS rebinding).
 * For `GET` requests, follows up to `maxRedirects` (default 5) while re-validating every hop.
 */
export const safeHttpRequest = async (options: SafeHttpRequestOptions): Promise<SafeHttpResponse> => {
  const {
    url,
    method = 'GET',
    headers = {},
    body,
    timeoutMs = 5_000,
    maxRedirects = method === 'GET' ? 5 : 0
  } = options

  const overallStart = Date.now()
  let currentUrl = url
  let lastSslExpiresAt: Date | null = null

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const hopResult = await executeSingleHop({
      url: currentUrl,
      method,
      headers,
      body,
      timeoutMs
    })

    if (hopResult.sslExpiresAt) {
      lastSslExpiresAt = hopResult.sslExpiresAt
    }

    if (REDIRECT_STATUSES.has(hopResult.statusCode) && hopResult.location && hop < maxRedirects) {
      const nextUrl = new URL(hopResult.location, currentUrl).toString()
      currentUrl = nextUrl
      continue
    }

    return {
      statusCode: hopResult.statusCode,
      responseMs: Date.now() - overallStart,
      sslExpiresAt: hopResult.sslExpiresAt ?? lastSslExpiresAt,
      body: hopResult.body
    }
  }

  throw new Error('Too many HTTP redirects')
}
