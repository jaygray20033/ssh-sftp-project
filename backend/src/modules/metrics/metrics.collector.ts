import env from '@common/config/env'
import logger from '@common/config/logger'
import { execStream } from '@common/utils/ssh-exec-stream'

import HostHealthService from '@modules/hosts/host-health.service'
import HostRepository from '@modules/hosts/host.repository'
import SshService from '@modules/hosts/ssh.service'

import { HostMetric } from '@entities/host-metric.entity'
import { Host } from '@entities/host.entity'

import HostMetricRepository from './host-metric.repository'
import { parseRawSample } from './metrics.parser'

// One command collects everything. /proc/stat is read twice, ~1s apart,
// so the CPU percent can be computed without persistent state.
const METRIC_COMMAND = [
  'echo ===S1===; cat /proc/stat; sleep 1; echo ===S2===; cat /proc/stat;',
  'echo ===M===; cat /proc/meminfo;',
  'echo ===D===; df -P /;',
  'echo ===L===; cat /proc/loadavg;',
  'echo ===U===; cat /proc/uptime;',
  'echo ===N===; cat /proc/net/dev'
].join(' ')

const COLLECT_TIMEOUT_MS = 10_000
const MAX_CONCURRENT_HOSTS = 5

// A row stored when collection failed: no values, just the timestamp + ok=false.
const failureRow = (hostId: string): Partial<HostMetric> => ({
  hostId,
  collectedAt: new Date(),
  cpuPercent: 0,
  memUsedMb: 0,
  memTotalMb: 0,
  diskUsedPercent: 0,
  load1: 0,
  load5: 0,
  load15: 0,
  uptimeSec: 0,
  netRxBytes: null,
  netTxBytes: null,
  ok: false
})

class MetricsCollectorService {
  /** Collect one host over SSH. Failures are stored as ok=false, never thrown. */
  static async collectHost(host: Host): Promise<void> {
    try {
      const client = await SshService.connect(host)
      try {
        const result = await execStream(client, METRIC_COMMAND, { timeoutMs: COLLECT_TIMEOUT_MS })
        const metrics = result.interrupted ? null : parseRawSample(result.stdout)
        if (metrics) {
          await HostMetricRepository.saveMany([{ ...metrics, hostId: host.id, collectedAt: new Date(), ok: true }])
          // A successful collection also proves the SSH port works: skip the TCP probe.
          HostHealthService.recordResult(host.id, true)
        } else {
          await HostMetricRepository.saveMany([failureRow(host.id)])
          HostHealthService.recordResult(host.id, false)
          logger.warn({ hostId: host.id }, 'Metrics output could not be parsed')
        }
      } finally {
        client.end()
      }
    } catch (err) {
      await HostMetricRepository.saveMany([failureRow(host.id)])
      HostHealthService.recordResult(host.id, false)
      logger.warn({ hostId: host.id, err: (err as Error).message }, 'Metrics collection failed')
    }
  }

  static async collectAll(): Promise<void> {
    // Only hosts with a trusted key can be reached through the SSH guard.
    const hosts = (await HostRepository.findAll()).filter((host) => host.hostKeyFingerprint)

    // Simple worker pool: at most MAX_CONCURRENT_HOSTS collections at a time.
    const queue = [...hosts]
    const workers = Array.from({ length: Math.min(MAX_CONCURRENT_HOSTS, queue.length) }, async () => {
      for (let host = queue.shift(); host; host = queue.shift()) {
        await this.collectHost(host)
      }
    })
    await Promise.allSettled(workers)
  }

  /** Periodic job over every trusted host. Returns a stop function for shutdown. */
  static startJob(): () => void {
    if (!env.METRICS_ENABLED) {
      logger.info('Metrics collection disabled (METRICS_ENABLED=false)')
      return () => {}
    }

    const intervalMs = env.METRICS_INTERVAL_SEC * 1000
    const run = () => {
      void this.collectAll().catch((err) => logger.error(err, 'Metrics collection cycle failed'))
    }

    const timer = setInterval(run, intervalMs)
    timer.unref()
    const first = setTimeout(run, 5_000)
    first.unref()

    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }
}

export default MetricsCollectorService
