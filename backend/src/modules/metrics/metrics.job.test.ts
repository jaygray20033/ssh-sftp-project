import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import HostMetricRepository from './host-metric.repository'
import { startMetricsRetentionJob } from './metrics.job'

vi.mock('./host-metric.repository', () => ({ default: { purgeExpired: vi.fn(async () => 3) } }))

describe('startMetricsRetentionJob', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('purges expired samples right away and on every interval', async () => {
    const stop = startMetricsRetentionJob()

    // First run is immediate.
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000)
    expect(HostMetricRepository.purgeExpired).toHaveBeenCalledTimes(2) // immediate + one interval tick

    // Further ticks keep purging.
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000)
    expect(HostMetricRepository.purgeExpired).toHaveBeenCalledTimes(3)

    stop()
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000)
    expect(HostMetricRepository.purgeExpired).toHaveBeenCalledTimes(3) // stopped
  })

  it('does not crash when the purge fails', async () => {
    vi.mocked(HostMetricRepository.purgeExpired).mockRejectedValueOnce(new Error('db down'))
    const stop = startMetricsRetentionJob()
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000)
    expect(HostMetricRepository.purgeExpired).toHaveBeenCalled()
    stop()
  })
})
