import logger from '@common/config/logger'
import { AlertState } from '@common/constants/alert.constant'

import PluginService from '@modules/plugins/plugin.service'

import type { AlertEvent } from '@entities/alert-event.entity'
import type { Host } from '@entities/host.entity'

import AlertEventRepository from './alert-event.repository'
import AlertRuleRepository from './alert-rule.repository'
import { AlertStateTracker, evaluateRuleSample, MetricSampleInput } from './alert.state-machine'

export type AlertTransitionListener = (event: AlertEvent) => void | Promise<void>

export interface ProcessAlertCheckInput {
  key: string
  userId: string
  ruleId: string | null
  hostId: string | null
  httpMonitorId?: string | null
  hostLabel: string
  metric: string
  threshold: number
  forSeconds: number
  cooldownSec: number
  breached: boolean
  value: number
  now: Date
  findExistingOpen?: () => Promise<AlertEvent | null>
}

class AlertEvaluatorService {
  private static readonly tracker = new AlertStateTracker()
  private static readonly hydratedKeys = new Set<string>()
  private static readonly listeners: AlertTransitionListener[] = []

  static onTransition(listener: AlertTransitionListener): void {
    this.listeners.push(listener)
  }

  static clearRuleState(ruleId: string): void {
    this.tracker.clearPrefix(`${ruleId}:`)
    for (const key of this.hydratedKeys) {
      if (key.startsWith(`${ruleId}:`)) this.hydratedKeys.delete(key)
    }
  }

  static clearTargetPrefix(prefix: string): void {
    this.tracker.clearPrefix(prefix)
    for (const key of this.hydratedKeys) {
      if (key.startsWith(prefix)) this.hydratedKeys.delete(key)
    }
  }

  /** Test helper: resets in-memory state between unit tests. */
  static resetForTests(): void {
    this.tracker.reset()
    this.hydratedKeys.clear()
  }

  private static async emitTransition(event: AlertEvent): Promise<void> {
    const at =
      (event.state === AlertState.RESOLVED ? event.resolvedAt : event.startedAt)?.toISOString() ??
      new Date().toISOString()
    void PluginService.emitAlert({
      hostLabel: event.hostLabel,
      metric: event.metric,
      value: Number(event.value),
      state: event.state,
      at
    })

    await Promise.allSettled(
      this.listeners.map(async (listener) => {
        try {
          await listener(event)
        } catch (err) {
          logger.warn({ err, alertEventId: event.id }, 'Alert transition listener failed')
        }
      })
    )
  }

  static async processCheck(input: ProcessAlertCheckInput): Promise<AlertEvent | null> {
    const {
      key,
      userId,
      ruleId,
      hostId,
      httpMonitorId,
      hostLabel,
      metric,
      threshold,
      forSeconds,
      cooldownSec,
      breached,
      value,
      now,
      findExistingOpen
    } = input

    if (!this.hydratedKeys.has(key)) {
      this.hydratedKeys.add(key)
      const openEvent = findExistingOpen
        ? await findExistingOpen()
        : ruleId && hostId
          ? await AlertEventRepository.findOpenForRuleAndHost(ruleId, hostId)
          : null
      if (openEvent) {
        this.tracker.seedFiring(key, openEvent.id, openEvent.startedAt)
      }
    }

    const activeEventId = this.tracker.getActiveEventId(key)
    const action = this.tracker.step({ key, breached, forSeconds, cooldownSec, now })

    if (action === 'fire') {
      const created = await AlertEventRepository.create({
        userId,
        ruleId,
        hostId,
        ...(httpMonitorId !== undefined ? ({ httpMonitorId } as Partial<AlertEvent>) : {}),
        hostLabel,
        metric,
        state: AlertState.FIRING,
        value,
        threshold,
        startedAt: now,
        resolvedAt: null
      })
      this.tracker.setActiveEventId(key, created.id)
      await this.emitTransition(created)
      return created
    }

    if (action === 'resolve') {
      const targetEventId =
        activeEventId ??
        (findExistingOpen
          ? (await findExistingOpen())?.id
          : ruleId && hostId
            ? (await AlertEventRepository.findOpenForRuleAndHost(ruleId, hostId))?.id
            : undefined)

      if (targetEventId) {
        const resolved = await AlertEventRepository.resolve(targetEventId, now)
        if (resolved) {
          await this.emitTransition(resolved)
          return resolved
        }
      }
    }

    return null
  }

  /** Evaluates every enabled alert rule applicable to `host` right after a metric sample is collected. */
  static async evaluateHostSample(host: Host, sample: MetricSampleInput & { collectedAt?: Date }): Promise<void> {
    const rules = await AlertRuleRepository.findMatchingEnabled(host.userId, host.id)
    if (rules.length === 0) return

    const now = sample.collectedAt ?? new Date()

    for (const rule of rules) {
      const evaluated = evaluateRuleSample(rule, sample)
      if (!evaluated) continue

      await this.processCheck({
        key: `${rule.id}:${host.id}`,
        userId: host.userId,
        ruleId: rule.id,
        hostId: host.id,
        hostLabel: host.name,
        metric: rule.metric,
        threshold: Number(rule.threshold),
        forSeconds: rule.forSeconds,
        cooldownSec: rule.cooldownSec,
        breached: evaluated.breached,
        value: evaluated.value,
        now
      })
    }
  }
}

export default AlertEvaluatorService
