import http from 'node:http'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import env from '@common/config/env'

import { HostNotAllowedError } from './network-guard'
import { safeHttpRequest } from './safe-http'

import type { AddressInfo } from 'node:net'

describe('safeHttpRequest (Node 22 lookup + SSRF-safe redirects)', () => {
  let server: http.Server
  let port: number

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      if (req.url === '/redirect-ok') {
        res.writeHead(301, { location: '/ok' })
        res.end()
        return
      }
      if (req.url === '/redirect-ssrf') {
        res.writeHead(302, { location: 'http://169.254.169.254/latest/meta-data/' })
        res.end()
        return
      }
      res.writeHead(200, { 'content-type': 'text/plain' })
      res.end('hello')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    port = (server.address() as AddressInfo).port
  })

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  })

  it('connects using DNS-pinned lookup on Node 22 and follows safe redirects', async () => {
    env.ALLOW_PRIVATE_HOSTS = true
    const res = await safeHttpRequest({ url: `http://localhost:${port}/redirect-ok` })
    expect(res.statusCode).toBe(200)
    expect(res.body).toBe('hello')
  })

  it('blocks a redirect that attempts to pivot to a disallowed internal IP', async () => {
    env.ALLOW_PRIVATE_HOSTS = false
    env.ALLOWED_HOSTS = ['localhost']
    try {
      await expect(safeHttpRequest({ url: `http://localhost:${port}/redirect-ssrf` })).rejects.toBeInstanceOf(
        HostNotAllowedError
      )
    } finally {
      env.ALLOWED_HOSTS = []
      env.ALLOW_PRIVATE_HOSTS = true
    }
  })
})
