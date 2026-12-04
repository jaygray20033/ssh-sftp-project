import crypto from 'node:crypto'
import net from 'node:net'

import { NextFunction, Request, Response } from 'express'
import { collectDefaultMetrics, Counter, Gauge, Histogram, Registry } from 'prom-client'

import env from '@common/config/env'

export type ErrorMetricType = 'validation' | 'ssh' | 'http_4xx' | 'http_5xx' | 'unhandled'
export type DeploymentMetricStatus = 'success' | 'failed' | 'cancelled' | 'rolled_back'

let openSshSessionsProvider: () => number = () => 0

export const setOpenSshSessionsProvider = (provider: () => number): void => {
  openSshSessionsProvider = provider
}

export const prometheusRegistry = new Registry()

collectDefaultMetrics({
  register: prometheusRegistry,
  prefix: 'shelldeck_'
})

export const sshSessionsOpenGauge = new Gauge({
  name: 'shelldeck_ssh_sessions_open',
  help: 'Current number of open interactive SSH terminal sessions',
  registers: [prometheusRegistry],
  collect() {
    this.set(openSshSessionsProvider())
  }
})

export const deploymentsTotalCounter = new Counter({
  name: 'shelldeck_deployments_total',
  help: 'Total number of deployments partitioned by final status',
  labelNames: ['status'] as const,
  registers: [prometheusRegistry]
})

// Pre-initialize label combinations so Prometheus sees zero-valued series from startup.
for (const status of ['success', 'failed', 'cancelled', 'rolled_back'] as const) {
  deploymentsTotalCounter.labels(status).inc(0)
}

export const errorsTotalCounter = new Counter({
  name: 'shelldeck_errors_total',
  help: 'Total number of API and SSH errors partitioned by category',
  labelNames: ['type'] as const,
  registers: [prometheusRegistry]
})

for (const type of ['validation', 'ssh', 'http_4xx', 'http_5xx', 'unhandled'] as const) {
  errorsTotalCounter.labels(type).inc(0)
}

export const httpRequestDurationHistogram = new Histogram({
  name: 'shelldeck_http_request_duration_seconds',
  help: 'HTTP request latency in seconds',
  labelNames: ['method', 'route', 'status_code'] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [prometheusRegistry]
})

export const recordDeploymentMetric = (status: DeploymentMetricStatus): void => {
  deploymentsTotalCounter.labels(status).inc()
}

export const recordErrorMetric = (type: ErrorMetricType): void => {
  errorsTotalCounter.labels(type).inc()
}

const UUID_REGEX = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi

const normalizeRouteLabel = (req: Request): string => {
  if (req.route?.path) {
    const routePath = typeof req.route.path === 'string' ? req.route.path : String(req.route.path)
    return `${req.baseUrl || ''}${routePath}` || '/'
  }
  const rawPath = (req.originalUrl || req.url || '/').split('?')[0] || '/'
  return rawPath.replace(UUID_REGEX, ':id')
}

export const prometheusHttpMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  if (req.path === '/metrics') {
    next()
    return
  }

  const startedNs = process.hrtime.bigint()
  res.on('finish', () => {
    const durationSec = Number(process.hrtime.bigint() - startedNs) / 1e9
    httpRequestDurationHistogram
      .labels(req.method, normalizeRouteLabel(req), String(res.statusCode))
      .observe(durationSec)
  })
  next()
}

const toPlainIpv4 = (ip: string): string | null => {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)
  if (mapped) return mapped[1]
  return net.isIP(ip) === 4 ? ip : null
}

/** True only for loopback and RFC1918 / IPv6 ULA / link-local addresses. */
export const isInternalNetworkIp = (rawIp: string | undefined): boolean => {
  if (!rawIp) return false
  const ip = rawIp.trim()
  const v4 = toPlainIpv4(ip)
  if (v4) {
    const [a, b] = v4.split('.').map(Number)
    if (a === 127 || a === 10) return true
    if (a === 172 && b >= 16 && b <= 31) return true
    if (a === 192 && b === 168) return true
    return false
  }
  if (net.isIP(ip) === 6) {
    const lower = ip.toLowerCase()
    if (lower === '::1') return true
    return /^f[cd][0-9a-f]{2}:/.test(lower) || /^fe[89ab][0-9a-f]:/.test(lower)
  }
  return false
}

const safeTokenCompare = (provided: string, expected: string): boolean => {
  const a = Buffer.from(provided, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length || a.length === 0) return false
  return crypto.timingSafeEqual(a, b)
}

export const authorizeMetricsScrape = (
  authHeader: string | undefined,
  clientIp: string | undefined
): { allowed: true } | { allowed: false; statusCode: 401 | 403 | 404; message: string } => {
  if (!env.PROMETHEUS_METRICS_ENABLED) {
    return { allowed: false, statusCode: 404, message: 'Route /metrics not found' }
  }

  if (env.METRICS_TOKEN.length > 0) {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader ?? '')
    if (!match || !safeTokenCompare(match[1].trim(), env.METRICS_TOKEN)) {
      return { allowed: false, statusCode: 401, message: 'Missing or invalid METRICS_TOKEN' }
    }
    return { allowed: true }
  }

  if (!isInternalNetworkIp(clientIp)) {
    return { allowed: false, statusCode: 403, message: 'Metrics endpoint is restricted to internal network' }
  }

  return { allowed: true }
}

export const servePrometheusMetrics = async (req: Request, res: Response): Promise<void> => {
  const decision = authorizeMetricsScrape(req.headers.authorization, req.ip || req.socket?.remoteAddress)
  if (!decision.allowed) {
    res.status(decision.statusCode).json({
      success: false,
      statusCode: decision.statusCode,
      message: decision.message
    })
    return
  }

  res.setHeader('Content-Type', prometheusRegistry.contentType)
  res.status(200).send(await prometheusRegistry.metrics())
}
