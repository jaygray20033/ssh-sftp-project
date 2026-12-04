import type { HttpMonitor, HttpMonitorStatus } from '@entities/http-monitor.entity'

export interface HttpMonitorResponse {
  id: string
  name: string
  url: string
  intervalSec: number
  expectedStatus: number
  timeoutMs: number
  slowThresholdMs: number
  enabled: boolean
  lastStatus: HttpMonitorStatus
  statusCode: number | null
  responseMs: number | null
  sslExpiresAt: Date | null
  sslDaysRemaining: number | null
  lastError: string | null
  lastCheckedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

export const computeSslDaysRemaining = (sslExpiresAt: Date | null, now = new Date()): number | null => {
  if (!sslExpiresAt) return null
  return Math.floor((sslExpiresAt.getTime() - now.getTime()) / 86_400_000)
}

export const toHttpMonitorResponse = (monitor: HttpMonitor, now = new Date()): HttpMonitorResponse => ({
  id: monitor.id,
  name: monitor.name,
  url: monitor.url,
  intervalSec: monitor.intervalSec,
  expectedStatus: monitor.expectedStatus,
  timeoutMs: monitor.timeoutMs,
  slowThresholdMs: monitor.slowThresholdMs,
  enabled: monitor.enabled,
  lastStatus: monitor.lastStatus,
  statusCode: monitor.statusCode,
  responseMs: monitor.responseMs,
  sslExpiresAt: monitor.sslExpiresAt,
  sslDaysRemaining: computeSslDaysRemaining(monitor.sslExpiresAt, now),
  lastError: monitor.lastError,
  lastCheckedAt: monitor.lastCheckedAt,
  createdAt: monitor.createdAt,
  updatedAt: monitor.updatedAt
})
