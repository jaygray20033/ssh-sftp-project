import { beforeEach, describe, expect, it } from 'vitest'

import env from '@common/config/env'

import {
  authorizeMetricsScrape,
  httpRequestDurationHistogram,
  recordDeploymentMetric,
  recordErrorMetric,
  servePrometheusMetrics,
  setOpenSshSessionsProvider
} from './prometheus.service'

import type { Request, Response } from 'express'

const invokeScrape = async (headers: Record<string, string>, ip = '203.0.113.10') => {
  let statusCode = 200
  let contentType = ''
  let body: unknown = ''

  const req = {
    headers,
    ip,
    socket: { remoteAddress: ip }
  } as unknown as Request

  const res = {
    setHeader: (k: string, v: string) => {
      if (k.toLowerCase() === 'content-type') contentType = v
    },
    status: (code: number) => {
      statusCode = code
      return res
    },
    json: (payload: unknown) => {
      body = payload
      return res
    },
    send: (payload: unknown) => {
      body = payload
      return res
    }
  } as unknown as Response

  await servePrometheusMetrics(req, res)
  return { statusCode, contentType, body }
}

describe('Prometheus /metrics endpoint (M11)', () => {
  beforeEach(() => {
    env.PROMETHEUS_METRICS_ENABLED = false
    env.METRICS_TOKEN = ''
    setOpenSshSessionsProvider(() => 0)
  })

  it('is disabled by default (returns 404)', async () => {
    const res = await invokeScrape({})
    expect(res.statusCode).toBe(404)
  })

  it('rejects requests without or with wrong METRICS_TOKEN and serves Prometheus exposition format with valid token', async () => {
    env.PROMETHEUS_METRICS_ENABLED = true
    env.METRICS_TOKEN = 'secret-prom-scrape-token'
    setOpenSshSessionsProvider(() => 3)
    recordDeploymentMetric('success')
    recordErrorMetric('ssh')
    httpRequestDurationHistogram.labels('GET', '/api/v1/hosts', '200').observe(0.042)

    const missing = await invokeScrape({}, '127.0.0.1')
    expect(missing.statusCode).toBe(401)

    const wrong = await invokeScrape({ authorization: 'Bearer wrong-token' }, '127.0.0.1')
    expect(wrong.statusCode).toBe(401)

    const valid = await invokeScrape({ authorization: 'Bearer secret-prom-scrape-token' }, '203.0.113.10')
    expect(valid.statusCode).toBe(200)
    expect(valid.contentType).toContain('text/plain')
    const text = String(valid.body)
    expect(text).toContain('shelldeck_ssh_sessions_open 3')
    expect(text).toContain('shelldeck_deployments_total{status="success"}')
    expect(text).toContain('shelldeck_errors_total{type="ssh"}')
    expect(text).toContain('shelldeck_http_request_duration_seconds_bucket')
  })

  it('allows private/loopback network only when enabled without METRICS_TOKEN', () => {
    env.PROMETHEUS_METRICS_ENABLED = true
    env.METRICS_TOKEN = ''

    expect(authorizeMetricsScrape(undefined, '127.0.0.1')).toEqual({ allowed: true })
    expect(authorizeMetricsScrape(undefined, '10.0.1.25')).toEqual({ allowed: true })
    expect(authorizeMetricsScrape(undefined, '::ffff:172.18.0.4')).toEqual({ allowed: true })
    expect(authorizeMetricsScrape(undefined, '8.8.8.8')).toMatchObject({ allowed: false, statusCode: 403 })
  })
})
