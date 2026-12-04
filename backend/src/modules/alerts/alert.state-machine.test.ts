import { describe, expect, it } from 'vitest'

import { AlertMetric, AlertOperator } from '@common/constants/alert.constant'

import { AlertStateTracker, evaluateRuleSample } from './alert.state-machine'

const t = (sec: number) => new Date(1_700_000_000_000 + sec * 1000)

describe('AlertStateTracker (M05 state machine)', () => {
  it('ignores transient threshold spikes shorter than forSeconds', () => {
    const tracker = new AlertStateTracker()
    const key = 'rule-1:host-1'

    expect(tracker.step({ key, breached: true, forSeconds: 60, cooldownSec: 300, now: t(0) })).toBe('none')
    expect(tracker.step({ key, breached: true, forSeconds: 60, cooldownSec: 300, now: t(45) })).toBe('none')
    // Recovers before reaching 60s
    expect(tracker.step({ key, breached: false, forSeconds: 60, cooldownSec: 300, now: t(55) })).toBe('none')
    // Next spike starts timer from scratch
    expect(tracker.step({ key, breached: true, forSeconds: 60, cooldownSec: 300, now: t(70) })).toBe('none')
    expect(tracker.isFiring(key)).toBe(false)
  })

  it('fires when breach persists >= forSeconds, avoids duplicate firing, and resolves on recovery', () => {
    const tracker = new AlertStateTracker()
    const key = 'rule-1:host-1'

    expect(tracker.step({ key, breached: true, forSeconds: 60, cooldownSec: 300, now: t(0) })).toBe('none')
    expect(tracker.step({ key, breached: true, forSeconds: 60, cooldownSec: 300, now: t(60) })).toBe('fire')
    expect(tracker.isFiring(key)).toBe(true)

    // Still breached: must not emit duplicate firing
    expect(tracker.step({ key, breached: true, forSeconds: 60, cooldownSec: 300, now: t(120) })).toBe('none')

    // Recovers: emits resolve once
    expect(tracker.step({ key, breached: false, forSeconds: 60, cooldownSec: 300, now: t(180) })).toBe('resolve')
    expect(tracker.isFiring(key)).toBe(false)
    expect(tracker.step({ key, breached: false, forSeconds: 60, cooldownSec: 300, now: t(240) })).toBe('none')
  })

  it('respects cooldownSec after firing + resolving before firing again', () => {
    const tracker = new AlertStateTracker()
    const key = 'rule-1:host-1'

    // Fires immediately at t=0 (forSeconds = 0)
    expect(tracker.step({ key, breached: true, forSeconds: 0, cooldownSec: 300, now: t(0) })).toBe('fire')
    // Resolves at t=30
    expect(tracker.step({ key, breached: false, forSeconds: 0, cooldownSec: 300, now: t(30) })).toBe('resolve')

    // Breaches again at t=100 (within 300s cooldown from t=0): suppressed
    expect(tracker.step({ key, breached: true, forSeconds: 0, cooldownSec: 300, now: t(100) })).toBe('none')
    expect(tracker.step({ key, breached: true, forSeconds: 0, cooldownSec: 300, now: t(299) })).toBe('none')

    // Once cooldown expires at t=300: fires again
    expect(tracker.step({ key, breached: true, forSeconds: 0, cooldownSec: 300, now: t(300) })).toBe('fire')
  })

  it('evaluates resource metrics and skips failed SSH samples unless metric is down', () => {
    const okSample = {
      cpuPercent: 42,
      memUsedMb: 1536,
      memTotalMb: 2048,
      diskUsedPercent: 88.5,
      load1: 1.75,
      ok: true
    }
    const failedSample = {
      cpuPercent: 0,
      memUsedMb: 0,
      memTotalMb: 0,
      diskUsedPercent: 0,
      load1: 0,
      ok: false
    }

    expect(
      evaluateRuleSample({ metric: AlertMetric.DISK, operator: AlertOperator.GT, threshold: 80 }, okSample)
    ).toEqual({ breached: true, value: 88.5 })

    expect(
      evaluateRuleSample({ metric: AlertMetric.MEM, operator: AlertOperator.GTE, threshold: 75 }, okSample)
    ).toEqual({ breached: true, value: 75 })

    // Failed collection returns null for disk/cpu/mem/load so firing alerts do not false-resolve
    expect(
      evaluateRuleSample({ metric: AlertMetric.DISK, operator: AlertOperator.GT, threshold: 80 }, failedSample)
    ).toBeNull()

    // Down metric triggers on ok=false and resolves on ok=true
    expect(
      evaluateRuleSample({ metric: AlertMetric.DOWN, operator: AlertOperator.EQ, threshold: 1 }, failedSample)
    ).toEqual({ breached: true, value: 1 })
    expect(
      evaluateRuleSample({ metric: AlertMetric.DOWN, operator: AlertOperator.EQ, threshold: 1 }, okSample)
    ).toEqual({ breached: false, value: 0 })
  })
})
