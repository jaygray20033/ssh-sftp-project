import { beforeEach, describe, expect, it, vi } from 'vitest'

import { HostStatus } from '@common/constants/host.constant'
import { NotFoundError } from '@common/errors'

import HostHealthStore from '@modules/hosts/host-health.store'
import HostRepository from '@modules/hosts/host.repository'
import HostService from '@modules/hosts/host.service'

import type { HostMetric } from '@entities/host-metric.entity'
import type { Host } from '@entities/host.entity'

import HostMetricRepository from './host-metric.repository'
import MetricsService from './metrics.service'

vi.mock('@modules/hosts/host.service', () => ({ default: { getOwnedHost: vi.fn() } }))
vi.mock('@modules/hosts/host.repository', () => ({ default: { findAllByUserId: vi.fn() } }))
vi.mock('@modules/hosts/host-health.store', () => ({ default: { get: vi.fn() } }))
vi.mock('./host-metric.repository', () => ({
  default: { findSince: vi.fn(), findLatest: vi.fn(), findLatestByHostIds: vi.fn() }
}))

const host = (partial: Partial<Host> = {}): Host =>
  ({
    id: 'host-1',
    userId: 'user-a',
    name: 'srv',
    hostname: '192.0.2.10',
    port: 22,
    username: 'dev',
    authType: 'password',
    encryptedSecret: 'v1:secret',
    encryptedPassphrase: null,
    hostKeyFingerprint: 'SHA256:abc',
    tags: [],
    lastConnectedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    ...partial
  }) as Host

const metric = (partial: Partial<HostMetric> = {}): HostMetric =>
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
    ...partial
  }) as HostMetric

// The mocked ownership check mirrors host.service: only the owner gets a host.
const seedOwnership = (ownerId: string, row: Host = host()) => {
  vi.mocked(HostService.getOwnedHost).mockImplementation((_id: string, userId: string) => {
    if (userId !== ownerId) return Promise.reject(new NotFoundError('Host not found'))
    return Promise.resolve(row)
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(HostHealthStore.get).mockReturnValue({ status: HostStatus.UNKNOWN, lastCheckedAt: null })
})

describe('MetricsService.getSeries', () => {
  it("returns another user's host as 404 without reading samples", async () => {
    seedOwnership('user-a')
    await expect(MetricsService.getSeries('host-1', 'user-b', '1h')).rejects.toBeInstanceOf(NotFoundError)
    expect(HostMetricRepository.findSince).not.toHaveBeenCalled()
  })

  it('reads samples of the owner and down-samples them', async () => {
    seedOwnership('user-a')
    vi.mocked(HostMetricRepository.findSince).mockResolvedValue(
      Array.from({ length: 600 }, (_, index) =>
        metric({ collectedAt: new Date(Date.parse('2026-11-19T10:00:00.000Z') + index * 5_000) })
      )
    )

    const series = await MetricsService.getSeries('host-1', 'user-a', '1h')

    expect(series.points.length).toBeLessThanOrEqual(300)
    expect(series.sampleCount).toBe(600)
    // The since boundary follows the requested range.
    const since = vi.mocked(HostMetricRepository.findSince).mock.calls[0][1]
    const expected = Date.now() - 60 * 60 * 1000
    expect(Math.abs(since.getTime() - expected)).toBeLessThan(5_000)
  })
})

describe('MetricsService.getLatest', () => {
  it('returns the newest point plus the in-memory status', async () => {
    seedOwnership('user-a')
    vi.mocked(HostHealthStore.get).mockReturnValue({ status: HostStatus.UP, lastCheckedAt: new Date() })
    vi.mocked(HostMetricRepository.findLatest).mockResolvedValue(metric())

    const latest = await MetricsService.getLatest('host-1', 'user-a')

    expect(latest).toMatchObject({ hostId: 'host-1', status: 'up' })
    expect(latest.metrics?.cpuPercent).toBe(10)
    expect(JSON.stringify(latest)).not.toContain('v1:secret')
  })

  it("hides another user's host", async () => {
    seedOwnership('user-a')
    await expect(MetricsService.getLatest('host-1', 'user-b')).rejects.toBeInstanceOf(NotFoundError)
  })

  it('works when no sample was collected yet', async () => {
    seedOwnership('user-a')
    vi.mocked(HostMetricRepository.findLatest).mockResolvedValue(null)
    const latest = await MetricsService.getLatest('host-1', 'user-a')
    expect(latest.metrics).toBeNull()
  })
})

describe('MetricsService.getOverview', () => {
  it('counts statuses and finds the busiest hosts', async () => {
    const hosts = [
      host({ id: 'host-1', name: 'web' }),
      host({ id: 'host-2', name: 'db' }),
      host({ id: 'host-3', name: 'down-box' })
    ]
    vi.mocked(HostRepository.findAllByUserId).mockResolvedValue([hosts, hosts.length])
    vi.mocked(HostHealthStore.get).mockImplementation((id: string) => {
      if (id === 'host-3') return { status: HostStatus.DOWN, lastCheckedAt: new Date() }
      return { status: HostStatus.UP, lastCheckedAt: new Date() }
    })
    vi.mocked(HostMetricRepository.findLatestByHostIds).mockResolvedValue([
      metric({ hostId: 'host-1', cpuPercent: 55, diskUsedPercent: 40 }),
      metric({ hostId: 'host-2', cpuPercent: 20, diskUsedPercent: 90 })
    ])

    const overview = await MetricsService.getOverview('user-a')

    expect(overview.summary).toMatchObject({ total: 3, up: 2, down: 1, unknown: 0 })
    expect(overview.summary.topCpu).toEqual({ hostId: 'host-1', name: 'web', value: 55 })
    expect(overview.summary.topDisk).toEqual({ hostId: 'host-2', name: 'db', value: 90 })
    // Only the owner's hosts are queried and no secret column is exposed.
    expect(HostRepository.findAllByUserId).toHaveBeenCalledWith('user-a', expect.anything())
    const json = JSON.stringify(overview)
    expect(json).not.toContain('v1:secret')
    expect(json).not.toContain('encryptedSecret')
  })

  it('uses the caller user id for the host query', async () => {
    vi.mocked(HostRepository.findAllByUserId).mockResolvedValue([[], 0])
    vi.mocked(HostMetricRepository.findLatestByHostIds).mockResolvedValue([])

    const overview = await MetricsService.getOverview('user-b')

    expect(HostRepository.findAllByUserId).toHaveBeenCalledWith('user-b', expect.anything())
    expect(overview.summary).toMatchObject({ total: 0, topCpu: null, topDisk: null })
  })
})
