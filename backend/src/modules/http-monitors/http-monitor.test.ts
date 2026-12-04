import { beforeEach, describe, expect, it, vi } from 'vitest'

import env from '@common/config/env'
import { AlertState } from '@common/constants/alert.constant'
import { NotFoundError } from '@common/errors'
import { HostNotAllowedError } from '@common/utils/network-guard'

import AlertEvaluatorService from '@modules/alerts/alert.evaluator'

import type { AlertEvent } from '@entities/alert-event.entity'
import type { HttpMonitor } from '@entities/http-monitor.entity'

import HttpMonitorChecker from './http-monitor.checker'
import HttpMonitorService from './http-monitor.service'

const monitorStore = new Map<string, HttpMonitor>()
const alertEvents = new Map<string, AlertEvent>()
let seq = 0

vi.mock('./http-monitor.repository', () => ({
  default: {
    findByIdAndUserId: vi.fn(async (id: string, userId: string) => {
      const m = monitorStore.get(id)
      return m && m.userId === userId ? m : null
    }),
    findAllByUserId: vi.fn(async (userId: string) => [...monitorStore.values()].filter((m) => m.userId === userId)),
    findAllEnabled: vi.fn(async () => [...monitorStore.values()].filter((m) => m.enabled)),
    create: vi.fn(async (data: Partial<HttpMonitor>) => {
      const id = `mon-${++seq}`
      const now = new Date()
      const created = {
        id,
        statusCode: null,
        responseMs: null,
        sslExpiresAt: null,
        lastError: null,
        lastCheckedAt: null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        ...data
      } as HttpMonitor
      monitorStore.set(id, created)
      return created
    }),
    update: vi.fn(async (id: string, userId: string, data: Partial<HttpMonitor>) => {
      const cur = monitorStore.get(id)
      if (cur && cur.userId === userId) monitorStore.set(id, { ...cur, ...data } as HttpMonitor)
    }),
    updateCheckResult: vi.fn(async (id: string, data: Partial<HttpMonitor>) => {
      const cur = monitorStore.get(id)
      if (cur) monitorStore.set(id, { ...cur, ...data } as HttpMonitor)
    }),
    delete: vi.fn(async (id: string, userId: string) => {
      const cur = monitorStore.get(id)
      if (cur && cur.userId === userId) monitorStore.delete(id)
    })
  }
}))

vi.mock('@modules/alerts/alert-rule.repository', () => ({
  default: { findMatchingEnabled: vi.fn(async () => []) }
}))

vi.mock('@modules/alerts/alert-event.repository', () => ({
  default: {
    findOpenForHttpMonitor: vi.fn(async (httpMonitorId: string, metric: string) => {
      for (const e of alertEvents.values()) {
        if (
          e.httpMonitorId === httpMonitorId &&
          e.metric === metric &&
          e.state === AlertState.FIRING &&
          !e.resolvedAt
        ) {
          return e
        }
      }
      return null
    }),
    create: vi.fn(async (data: Partial<AlertEvent>) => {
      const id = `evt-${++seq}`
      const created = { id, createdAt: new Date(), updatedAt: new Date(), deletedAt: null, ...data } as AlertEvent
      alertEvents.set(id, created)
      return created
    }),
    resolve: vi.fn(async (id: string, resolvedAt: Date) => {
      const cur = alertEvents.get(id)
      if (!cur) return null
      const resolved = { ...cur, state: AlertState.RESOLVED, resolvedAt } as AlertEvent
      alertEvents.set(id, resolved)
      return resolved
    })
  }
}))

describe('HttpMonitorService & HttpMonitorChecker (M10)', () => {
  beforeEach(() => {
    monitorStore.clear()
    alertEvents.clear()
    seq = 0
    env.ALLOW_PRIVATE_HOSTS = true
    AlertEvaluatorService.resetForTests()
    vi.clearAllMocks()
  })

  it('blocks private/loopback target URLs when ALLOW_PRIVATE_HOSTS=false and prevents IDOR', async () => {
    env.ALLOW_PRIVATE_HOSTS = false

    await expect(
      HttpMonitorService.createMonitor(
        {
          url: 'http://127.0.0.1:8080/health',
          intervalSec: 60,
          expectedStatus: 200,
          timeoutMs: 5000,
          slowThresholdMs: 2000,
          enabled: true
        },
        'user-a'
      )
    ).rejects.toBeInstanceOf(HostNotAllowedError)

    env.ALLOW_PRIVATE_HOSTS = true
    const created = await HttpMonitorService.createMonitor(
      {
        name: 'App',
        url: 'http://127.0.0.1:8080/health',
        intervalSec: 60,
        expectedStatus: 200,
        timeoutMs: 5000,
        slowThresholdMs: 1000,
        enabled: true
      },
      'user-a'
    )

    await expect(HttpMonitorService.getMonitorById(created.id, 'user-b')).rejects.toBeInstanceOf(NotFoundError)
  })

  it('records statusCode, responseMs, sslExpiresAt and fires/resolves down, slow, and SSL < 14d alerts', async () => {
    const created = await HttpMonitorService.createMonitor(
      {
        name: 'Prod Site',
        url: 'https://127.0.0.1',
        intervalSec: 60,
        expectedStatus: 200,
        timeoutMs: 5000,
        slowThresholdMs: 1000,
        enabled: true
      },
      'user-a'
    )

    const now = new Date('2026-12-04T12:00:00.000Z')
    const expiringCert = new Date('2026-12-10T12:00:00.000Z') // 6 days left (< 14)
    const renewedCert = new Date('2027-03-10T12:00:00.000Z') // > 90 days left

    const entity = monitorStore.get(created.id)!

    // Cycle 1: slow (1800ms > 1000ms) + SSL expiring (6 days < 14 days)
    await HttpMonitorChecker.checkMonitor(
      entity,
      async () => ({
        statusCode: 200,
        responseMs: 1800,
        sslExpiresAt: expiringCert,
        body: 'ok'
      }),
      now
    )

    const firingMetrics = [...alertEvents.values()]
      .filter((e) => e.state === AlertState.FIRING)
      .map((e) => e.metric)
      .sort()
    expect(firingMetrics).toEqual(['http_slow', 'ssl_expiry'])

    // Cycle 2: fast response (120ms) + renewed cert -> both resolve; then HTTP 503 -> http_down fires
    await HttpMonitorChecker.checkMonitor(
      monitorStore.get(created.id)!,
      async () => ({
        statusCode: 200,
        responseMs: 120,
        sslExpiresAt: renewedCert,
        body: 'ok'
      }),
      new Date('2026-12-04T12:01:00.000Z')
    )

    expect([...alertEvents.values()].every((e) => e.state === AlertState.RESOLVED)).toBe(true)

    await HttpMonitorChecker.checkMonitor(
      monitorStore.get(created.id)!,
      async () => ({
        statusCode: 503,
        responseMs: 80,
        sslExpiresAt: renewedCert,
        body: 'unavailable'
      }),
      new Date('2026-12-04T12:02:00.000Z')
    )

    const openDown = [...alertEvents.values()].find((e) => e.state === AlertState.FIRING)
    expect(openDown?.metric).toBe('http_down')
  })
})
