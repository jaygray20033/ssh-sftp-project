import logger from '@common/config/logger'
import { METRICS_RETENTION_JOB_INTERVAL_MS } from '@common/constants/config.constant'

import HostMetricRepository from './host-metric.repository'

/**
 * Hourly retention job for host metrics (M01): deletes samples past
 * METRICS_RETENTION_DAYS. Returns a stop function for graceful shutdown.
 */
export const startMetricsRetentionJob = (): (() => void) => {
  const run = async () => {
    try {
      const deleted = await HostMetricRepository.purgeExpired()
      if (deleted > 0) logger.info(`Metrics retention: deleted ${deleted} old samples`)
    } catch (err) {
      logger.error(err, 'Metrics retention job failed')
    }
  }

  void run()
  const timer = setInterval(() => void run(), METRICS_RETENTION_JOB_INTERVAL_MS)
  return () => clearInterval(timer)
}
