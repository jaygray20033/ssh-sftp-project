import { describe, expect, it } from 'vitest'

import type { HostMetric } from '@entities/host-metric.entity'

import { MAX_METRIC_POINTS, downsampleMetrics } from './metrics.downsample'

const sample = (overrides: Partial<HostMetric> = {}): HostMetric =>
  ({
    id: 'metric-1',
    hostId: 'host-1',
    collectedAt: new Date('2026-11-19T10:00:00.000Z'),
    cpuPercent: 10,
    memUsedMb: 100,
    memTotalMb: 1000,
    diskUsedPercent: 20,
    load1: 0.1,
    load5: 0.2,
    load15: 0.3,
    uptimeSec: 1000,
    netRxBytes: 500,
    netTxBytes: 600,
    ok: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides
  }) as HostMetric

const at = (seconds: number) => new Date(Date.parse('2026-11-19T10:00:00.000Z') + seconds * 1000)

describe('downsampleMetrics', () => {
  it('returns an empty array for no samples', () => {
    expect(downsampleMetrics([])).toEqual([])
  })

  it('passes short series through unchanged', () => {
    const points = downsampleMetrics([sample(), sample({ collectedAt: at(60), cpuPercent: 40 })])
    expect(points).toHaveLength(2)
    expect(points.map((point) => point.cpuPercent)).toEqual([10, 40])
  })

  it('never returns more than 300 points and averages each bucket', () => {
    // 1000 raw samples one second apart.
    const samples = Array.from({ length: 1000 }, (_, index) =>
      sample({ collectedAt: at(index), cpuPercent: index % 100 })
    )
    const points = downsampleMetrics(samples)

    expect(points.length).toBe(MAX_METRIC_POINTS)
    // Timestamps stay in order and inside the source window.
    const times = points.map((point) => Date.parse(point.collectedAt))
    expect([...times].sort((a, b) => a - b)).toEqual(times)
    expect(times[0]).toBeGreaterThanOrEqual(at(0).getTime())
    expect(times[times.length - 1]).toBeLessThanOrEqual(at(999).getTime())
    // Bucket averages are real averages of the raw values.
    const firstSamples = samples.slice(0, 5).map((row) => row.cpuPercent)
    expect(points[0].cpuPercent).toBeGreaterThanOrEqual(Math.min(...firstSamples))
    expect(points[0].cpuPercent).toBeLessThanOrEqual(Math.max(...firstSamples))
  })

  it('uses exactly the requested number of buckets when down-sampling', () => {
    // Four samples over 30s into 2 buckets: [0s, 10s] and [20s, 30s].
    const samples = [0, 10, 20, 30].map((seconds, index) =>
      sample({ collectedAt: at(seconds), cpuPercent: 10 * (index + 1) })
    )
    const points = downsampleMetrics(samples, 2)
    expect(points).toHaveLength(2)
    expect(points[0].cpuPercent).toBe(15)
    expect(points[1].cpuPercent).toBe(35)
  })

  it('keeps null values for buckets with only failed samples', () => {
    const samples = [
      sample({ collectedAt: at(0), cpuPercent: 10 }),
      sample({ collectedAt: at(10), cpuPercent: 20 }),
      sample({ collectedAt: at(20), cpuPercent: 0, ok: false }),
      sample({ collectedAt: at(30), cpuPercent: 0, ok: false })
    ]
    const points = downsampleMetrics(samples, 2)
    expect(points[1].ok).toBe(false)
    expect(points[1].cpuPercent).toBeNull()
    expect(points[1].memUsedMb).toBeNull()
    expect(points[1].netRxBytes).toBeNull()
  })

  it('converts bigint strings (pg) to numbers', () => {
    const point = downsampleMetrics([
      sample({ uptimeSec: '86400' as unknown as number, netRxBytes: '1234' as unknown as number })
    ])[0]
    expect(point.uptimeSec).toBe(86400)
    expect(point.netRxBytes).toBe(1234)
  })
})
