import type { HostMetric } from '@entities/host-metric.entity'

// Charts never need more than ~300 points: the API buckets raw samples.
export const MAX_METRIC_POINTS = 300

// One chart point. Invalid/missing values are null so charts can show a gap
// instead of pretending a failed collection was a real zero.
export type MetricPoint = {
  collectedAt: string
  cpuPercent: number | null
  memUsedMb: number | null
  memTotalMb: number | null
  diskUsedPercent: number | null
  load1: number | null
  load5: number | null
  load15: number | null
  uptimeSec: number | null
  netRxBytes: number | null
  netTxBytes: number | null
  ok: boolean
}

// pg returns bigint columns as strings; convert defensively.
const toNumber = (value: unknown): number | null => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

const round = (value: number, digits = 2) => Number(value.toFixed(digits))

// Single row -> chart point (no aggregation).
export function toMetricPoint(sample: HostMetric): MetricPoint {
  return {
    collectedAt: new Date(sample.collectedAt).toISOString(),
    cpuPercent: sample.cpuPercent === null ? null : round(sample.cpuPercent),
    memUsedMb: toNumber(sample.memUsedMb),
    memTotalMb: toNumber(sample.memTotalMb),
    diskUsedPercent: sample.diskUsedPercent === null ? null : round(sample.diskUsedPercent),
    load1: sample.load1 === null ? null : round(sample.load1),
    load5: sample.load5 === null ? null : round(sample.load5),
    load15: sample.load15 === null ? null : round(sample.load15),
    uptimeSec: toNumber(sample.uptimeSec),
    netRxBytes: toNumber(sample.netRxBytes),
    netTxBytes: toNumber(sample.netTxBytes),
    ok: sample.ok
  }
}

type Bucket = {
  collectedAt: string
  okSamples: number
  totalSamples: number
  cpu: number
  memUsed: number
  memTotal: number
  disk: number
  load1: number
  load5: number
  load15: number
  uptime: number
  rx: number
  rxCount: number
  tx: number
  txCount: number
}

const emptyBucket = (collectedAt: string): Bucket => ({
  collectedAt,
  okSamples: 0,
  totalSamples: 0,
  cpu: 0,
  memUsed: 0,
  memTotal: 0,
  disk: 0,
  load1: 0,
  load5: 0,
  load15: 0,
  uptime: 0,
  rx: 0,
  rxCount: 0,
  tx: 0,
  txCount: 0
})

/**
 * Down-sample samples (already sorted oldest -> newest) into at most `maxPoints`
 * buckets, averaging only the successful samples of each bucket. A bucket with
 * no successful sample keeps null values and `ok: false`.
 */
export function downsampleMetrics(samples: HostMetric[], maxPoints = MAX_METRIC_POINTS): MetricPoint[] {
  if (samples.length === 0) return []
  if (samples.length <= maxPoints) return samples.map(toMetricPoint)

  const times = samples.map((sample) => new Date(sample.collectedAt).getTime())
  const start = times[0]
  const end = times[times.length - 1]
  // +1 so the newest sample lands in the last bucket, not beyond it.
  const bucketSize = (Math.max(end - start, 1) + 1) / maxPoints

  const buckets: Bucket[] = []
  samples.forEach((sample, index) => {
    const position = Math.min(maxPoints - 1, Math.max(0, Math.floor((times[index] - start) / bucketSize)))
    const bucket = (buckets[position] ??= emptyBucket(new Date(start + position * bucketSize).toISOString()))
    bucket.totalSamples += 1
    if (!sample.ok) return
    bucket.okSamples += 1
    bucket.cpu += sample.cpuPercent ?? 0
    bucket.memUsed += Number(sample.memUsedMb ?? 0)
    bucket.memTotal += Number(sample.memTotalMb ?? 0)
    bucket.disk += sample.diskUsedPercent ?? 0
    bucket.load1 += sample.load1 ?? 0
    bucket.load5 += sample.load5 ?? 0
    bucket.load15 += sample.load15 ?? 0
    bucket.uptime += Number(sample.uptimeSec ?? 0)
    if (sample.netRxBytes !== null) {
      bucket.rx += Number(sample.netRxBytes)
      bucket.rxCount += 1
    }
    if (sample.netTxBytes !== null) {
      bucket.tx += Number(sample.netTxBytes)
      bucket.txCount += 1
    }
  })

  return buckets.map((bucket) => {
    if (bucket.okSamples === 0) {
      return {
        collectedAt: bucket.collectedAt,
        cpuPercent: null,
        memUsedMb: null,
        memTotalMb: null,
        diskUsedPercent: null,
        load1: null,
        load5: null,
        load15: null,
        uptimeSec: null,
        netRxBytes: null,
        netTxBytes: null,
        ok: false
      }
    }
    const avg = (sum: number) => round(sum / bucket.okSamples)
    return {
      collectedAt: bucket.collectedAt,
      cpuPercent: avg(bucket.cpu),
      memUsedMb: Math.round(bucket.memUsed / bucket.okSamples),
      memTotalMb: Math.round(bucket.memTotal / bucket.okSamples),
      diskUsedPercent: avg(bucket.disk),
      load1: avg(bucket.load1),
      load5: avg(bucket.load5),
      load15: avg(bucket.load15),
      uptimeSec: Math.round(bucket.uptime / bucket.okSamples),
      netRxBytes: bucket.rxCount > 0 ? Math.round(bucket.rx / bucket.rxCount) : null,
      netTxBytes: bucket.txCount > 0 ? Math.round(bucket.tx / bucket.txCount) : null,
      ok: true
    }
  })
}
