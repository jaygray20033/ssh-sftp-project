import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AlertMetric, AlertOperator, AlertState } from '@common/constants/alert.constant'
import { NotFoundError } from '@common/errors'

import HostService from '@modules/hosts/host.service'

import type { AlertEvent } from '@entities/alert-event.entity'
import type { AlertRule } from '@entities/alert-rule.entity'
import type { Host } from '@entities/host.entity'

import AlertEventRepository from './alert-event.repository'
import AlertRuleRepository from './alert-rule.repository'
import AlertEvaluatorService from './alert.evaluator'
import AlertService from './alert.service'

vi.mock('@modules/hosts/host.service', () => ({
  default: { getOwnedHost: vi.fn() }
}))

const rulesStore = new Map<string, AlertRule>()
const eventsStore = new Map<string, AlertEvent>()
let seq = 0

vi.mock('./alert-rule.repository', () => ({
  default: {
    findByIdAndUserId: vi.fn(async (id: string, userId: string) => {
      const rule = rulesStore.get(id)
      return rule && rule.userId === userId ? rule : null
    }),
    findAllByUserId: vi.fn(async (userId: string) => {
      const items = [...rulesStore.values()].filter((r) => r.userId === userId)
      return [items, items.length] as const
    }),
    findMatchingEnabled: vi.fn(async (userId: string, hostId: string) =>
      [...rulesStore.values()].filter(
        (r) => r.userId === userId && r.enabled && (r.hostId === null || r.hostId === hostId)
      )
    ),
    create: vi.fn(async (data: Partial<AlertRule>) => {
      const id = `rule-${++seq}`
      const now = new Date()
      const created = { id, createdAt: now, updatedAt: now, deletedAt: null, ...data } as AlertRule
      rulesStore.set(id, created)
      return created
    }),
    update: vi.fn(async (id: string, userId: string, data: Partial<AlertRule>) => {
      const existing = rulesStore.get(id)
      if (existing && existing.userId === userId) {
        rulesStore.set(id, { ...existing, ...data, updatedAt: new Date() } as AlertRule)
      }
    }),
    delete: vi.fn(async (id: string, userId: string) => {
      const existing = rulesStore.get(id)
      if (existing && existing.userId === userId) rulesStore.delete(id)
    })
  }
}))

vi.mock('./alert-event.repository', () => ({
  default: {
    findAllByUserId: vi.fn(async (userId: string) => {
      const items = [...eventsStore.values()].filter((e) => e.userId === userId)
      return [items, items.length] as const
    }),
    findOpenForRuleAndHost: vi.fn(async (ruleId: string, hostId: string) => {
      for (const e of eventsStore.values()) {
        if (e.ruleId === ruleId && e.hostId === hostId && e.state === AlertState.FIRING && !e.resolvedAt) {
          return e
        }
      }
      return null
    }),
    findOpenByRuleId: vi.fn(async (ruleId: string, userId: string) =>
      [...eventsStore.values()].filter(
        (e) => e.ruleId === ruleId && e.userId === userId && e.state === AlertState.FIRING && !e.resolvedAt
      )
    ),
    create: vi.fn(async (data: Partial<AlertEvent>) => {
      const id = `event-${++seq}`
      const created = { id, createdAt: new Date(), updatedAt: new Date(), deletedAt: null, ...data } as AlertEvent
      eventsStore.set(id, created)
      return created
    }),
    resolve: vi.fn(async (id: string, resolvedAt: Date) => {
      const existing = eventsStore.get(id)
      if (!existing) return null
      const updated = { ...existing, state: AlertState.RESOLVED, resolvedAt } as AlertEvent
      eventsStore.set(id, updated)
      return updated
    })
  }
}))

const makeHost = (): Host =>
  ({
    id: 'host-1',
    userId: 'user-a',
    name: 'prod-vps',
    hostname: '10.0.0.5',
    port: 22
  }) as Host

describe('AlertService & AlertEvaluatorService (M05)', () => {
  beforeEach(() => {
    rulesStore.clear()
    eventsStore.clear()
    seq = 0
    AlertEvaluatorService.resetForTests()
    vi.clearAllMocks()
    vi.mocked(HostService.getOwnedHost).mockResolvedValue(makeHost())
  })

  it('prevents user B from reading, updating, or deleting user A alert rules (IDOR)', async () => {
    const rule = await AlertService.createRule(
      {
        name: 'Disk > 50%',
        hostId: null,
        metric: AlertMetric.DISK,
        operator: AlertOperator.GT,
        threshold: 50,
        forSeconds: 0,
        cooldownSec: 60,
        enabled: true
      },
      'user-a'
    )

    await expect(AlertService.getRuleById(rule.id, 'user-b')).rejects.toBeInstanceOf(NotFoundError)
    await expect(AlertService.updateRule(rule.id, 'user-b', { threshold: 90 })).rejects.toBeInstanceOf(NotFoundError)
    await expect(AlertService.deleteRule(rule.id, 'user-b')).rejects.toBeInstanceOf(NotFoundError)
    expect(AlertRuleRepository.delete).not.toHaveBeenCalled()
  })

  it('fires AlertEvent when low disk threshold is breached and resolves when threshold is raised', async () => {
    const rule = await AlertService.createRule(
      {
        hostId: null,
        metric: AlertMetric.DISK,
        operator: AlertOperator.GT,
        threshold: 10,
        forSeconds: 0,
        cooldownSec: 300,
        enabled: true
      },
      'user-a'
    )

    const host = makeHost()
    const t0 = new Date('2026-12-04T10:00:00.000Z')
    const t1 = new Date('2026-12-04T10:01:00.000Z')

    // Disk at 43.2% > 10% -> firing event created
    await AlertEvaluatorService.evaluateHostSample(host, {
      cpuPercent: 5,
      memUsedMb: 512,
      memTotalMb: 2048,
      diskUsedPercent: 43.2,
      load1: 0.2,
      ok: true,
      collectedAt: t0
    })

    let events = await AlertService.getEvents('user-a', { limit: 20, offset: 0 })
    expect(events.entries).toHaveLength(1)
    expect(events.entries[0]).toMatchObject({
      ruleId: rule.id,
      hostId: host.id,
      state: AlertState.FIRING,
      value: 43.2,
      resolvedAt: null
    })

    // Raise threshold to 90% -> disk 43.2% is no longer breached -> resolves existing event
    await AlertService.updateRule(rule.id, 'user-a', { threshold: 90 })
    await AlertEvaluatorService.evaluateHostSample(host, {
      cpuPercent: 5,
      memUsedMb: 512,
      memTotalMb: 2048,
      diskUsedPercent: 43.2,
      load1: 0.2,
      ok: true,
      collectedAt: t1
    })

    events = await AlertService.getEvents('user-a', { limit: 20, offset: 0 })
    expect(events.entries).toHaveLength(1)
    expect(events.entries[0]).toMatchObject({
      state: AlertState.RESOLVED,
      resolvedAt: t1
    })
    expect(AlertEventRepository.resolve).toHaveBeenCalledTimes(1)
  })
})
