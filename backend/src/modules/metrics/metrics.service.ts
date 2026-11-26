import HostHealthStore from '@modules/hosts/host-health.store'
import HostRepository from '@modules/hosts/host.repository'
import HostService from '@modules/hosts/host.service'

import { MetricsRange } from './dto'
import HostMetricRepository from './host-metric.repository'
import { MetricPoint, downsampleMetrics, toMetricPoint } from './metrics.downsample'

// How far back each range looks. Samples are then down-sampled for the charts.
const RANGE_MS: Record<MetricsRange, number> = {
  '1h': 60 * 60 * 1000,
  '6h': 6 * 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000
}

type OverviewHost = {
  id: string
  name: string
  hostname: string
  port: number
  status: string
  lastCheckedAt: string | null
  metrics: MetricPoint | null
}

type TopHost = { hostId: string; name: string; value: number } | null

class MetricsService {
  /** Time series for one host. Ownership is checked first: other users get 404. */
  static async getSeries(hostId: string, userId: string, range: MetricsRange) {
    const host = await HostService.getOwnedHost(hostId, userId)
    const since = new Date(Date.now() - RANGE_MS[range])
    const samples = await HostMetricRepository.findSince(host.id, since)
    return {
      hostId: host.id,
      range,
      points: downsampleMetrics(samples),
      // Raw sample count, useful to explain gaps in the chart.
      sampleCount: samples.length
    }
  }

  /** Newest sample plus the in-memory up/down status of the host. */
  static async getLatest(hostId: string, userId: string) {
    const host = await HostService.getOwnedHost(hostId, userId)
    const latest = await HostMetricRepository.findLatest(host.id)
    const health = HostHealthStore.get(host.id)
    return {
      hostId: host.id,
      status: health.status,
      lastCheckedAt: health.lastCheckedAt ? health.lastCheckedAt.toISOString() : null,
      metrics: latest ? toMetricPoint(latest) : null
    }
  }

  /** Dashboard summary over every host of the current user. */
  static async getOverview(userId: string) {
    // limit is high on purpose: the dashboard shows all hosts of one user.
    const [hosts] = await HostRepository.findAllByUserId(userId, { limit: 1000, offset: 0 })
    const latest = await HostMetricRepository.findLatestByHostIds(hosts.map((host) => host.id))
    const byHost = new Map(latest.map((sample) => [sample.hostId, toMetricPoint(sample)]))

    const entries: OverviewHost[] = hosts.map((host) => {
      const health = HostHealthStore.get(host.id)
      return {
        id: host.id,
        name: host.name,
        hostname: host.hostname,
        port: host.port,
        status: health.status,
        lastCheckedAt: health.lastCheckedAt ? health.lastCheckedAt.toISOString() : null,
        metrics: byHost.get(host.id) ?? null
      }
    })

    const up = entries.filter((entry) => entry.status === 'up').length
    const down = entries.filter((entry) => entry.status === 'down').length

    const topBy = (pick: (point: MetricPoint) => number | null): TopHost => {
      const candidates = entries
        .filter((entry) => entry.metrics?.ok)
        .map((entry) => ({ hostId: entry.id, name: entry.name, value: pick(entry.metrics!) }))
        .filter((item): item is { hostId: string; name: string; value: number } => item.value !== null)
      if (candidates.length === 0) return null
      return candidates.reduce((best, item) => (item.value > best.value ? item : best))
    }

    return {
      summary: {
        total: entries.length,
        up,
        down,
        unknown: entries.length - up - down,
        topCpu: topBy((point) => point.cpuPercent),
        topDisk: topBy((point) => point.diskUsedPercent)
      },
      hosts: entries
    }
  }
}

export default MetricsService
