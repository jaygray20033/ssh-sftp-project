import { AlertMetric, AlertOperator } from '@common/constants/alert.constant'

export interface MetricSampleInput {
  cpuPercent: number
  memUsedMb: number
  memTotalMb: number
  diskUsedPercent: number
  load1: number
  ok: boolean
}

export type TransitionAction = 'none' | 'fire' | 'resolve'

interface TrackerEntry {
  breachStartedAt: Date | null
  firing: boolean
  activeEventId: string | null
  lastFiredAt: Date | null
}

export const evaluateComparison = (value: number, operator: AlertOperator, threshold: number): boolean => {
  switch (operator) {
    case AlertOperator.GT:
      return value > threshold
    case AlertOperator.GTE:
      return value >= threshold
    case AlertOperator.LT:
      return value < threshold
    case AlertOperator.LTE:
      return value <= threshold
    case AlertOperator.EQ:
      return value === threshold
  }
}

/**
 * Extracts the numeric metric value from a collected sample.
 * Returns `null` when a resource metric cannot be evaluated because SSH collection failed (`ok = false`).
 */
export const extractMetricValue = (metric: AlertMetric, sample: MetricSampleInput): number | null => {
  if (metric === AlertMetric.DOWN) {
    return sample.ok ? 0 : 1
  }

  if (!sample.ok) return null

  switch (metric) {
    case AlertMetric.CPU:
      return sample.cpuPercent
    case AlertMetric.MEM:
      return sample.memTotalMb > 0 ? Number(((sample.memUsedMb / sample.memTotalMb) * 100).toFixed(2)) : null
    case AlertMetric.DISK:
      return sample.diskUsedPercent
    case AlertMetric.LOAD:
      return sample.load1
  }
}

export const evaluateRuleSample = (
  rule: { metric: AlertMetric; operator: AlertOperator; threshold: number },
  sample: MetricSampleInput
): { breached: boolean; value: number } | null => {
  const value = extractMetricValue(rule.metric, sample)
  if (value === null) return null

  if (rule.metric === AlertMetric.DOWN) {
    return { breached: !sample.ok, value }
  }

  return {
    breached: evaluateComparison(value, rule.operator, rule.threshold),
    value
  }
}

/**
 * Pure state machine per `(rule, target)` key:
 * - Fires only after continuous breach >= `forSeconds` and outside `cooldownSec`.
 * - Resolves immediately when a firing key is no longer breached.
 */
export class AlertStateTracker {
  private readonly entries = new Map<string, TrackerEntry>()

  private getOrCreate(key: string): TrackerEntry {
    let entry = this.entries.get(key)
    if (!entry) {
      entry = {
        breachStartedAt: null,
        firing: false,
        activeEventId: null,
        lastFiredAt: null
      }
      this.entries.set(key, entry)
    }
    return entry
  }

  seedFiring(key: string, eventId: string, startedAt: Date): void {
    const entry = this.getOrCreate(key)
    if (!entry.firing) {
      entry.firing = true
      entry.activeEventId = eventId
      entry.breachStartedAt = startedAt
      entry.lastFiredAt = entry.lastFiredAt ?? startedAt
    }
  }

  setActiveEventId(key: string, eventId: string | null): void {
    const entry = this.entries.get(key)
    if (entry) entry.activeEventId = eventId
  }

  getActiveEventId(key: string): string | null {
    return this.entries.get(key)?.activeEventId ?? null
  }

  isFiring(key: string): boolean {
    return this.entries.get(key)?.firing ?? false
  }

  clearPrefix(prefix: string): void {
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) this.entries.delete(key)
    }
  }

  reset(): void {
    this.entries.clear()
  }

  step(params: {
    key: string
    breached: boolean
    forSeconds: number
    cooldownSec: number
    now: Date
  }): TransitionAction {
    const { key, breached, forSeconds, cooldownSec, now } = params
    const entry = this.getOrCreate(key)

    if (breached) {
      if (entry.firing) return 'none'

      if (!entry.breachStartedAt) {
        entry.breachStartedAt = now
      }

      const elapsedSec = (now.getTime() - entry.breachStartedAt.getTime()) / 1000
      if (elapsedSec < forSeconds) return 'none'

      if (entry.lastFiredAt && cooldownSec > 0) {
        const sinceLastFireSec = (now.getTime() - entry.lastFiredAt.getTime()) / 1000
        if (sinceLastFireSec < cooldownSec) return 'none'
      }

      entry.firing = true
      entry.lastFiredAt = now
      return 'fire'
    }

    entry.breachStartedAt = null
    if (entry.firing) {
      entry.firing = false
      entry.activeEventId = null
      return 'resolve'
    }

    return 'none'
  }
}
