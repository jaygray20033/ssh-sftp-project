import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { hostsService } from '@lib/services/hosts.service'
import { metricsService } from '@lib/services/metrics.service'
import type { MetricsRange } from '@lib/types'

// Auto refresh so the charts move while the page stays open.
const REFRESH_MS = 30_000

export function useHostDetail(hostId: string) {
  const [range, setRange] = useState<MetricsRange>('1h')

  const host = useQuery({
    queryKey: ['hosts', 'by-id', hostId],
    queryFn: () => hostsService.getHost(hostId),
    enabled: Boolean(hostId)
  })

  const series = useQuery({
    queryKey: ['metrics', hostId, range],
    queryFn: () => metricsService.getHostMetrics(hostId, range),
    enabled: Boolean(hostId),
    refetchInterval: REFRESH_MS,
    retry: false
  })

  const latest = useQuery({
    queryKey: ['metrics', hostId, 'latest'],
    queryFn: () => metricsService.getLatestHostMetrics(hostId),
    enabled: Boolean(hostId),
    refetchInterval: REFRESH_MS,
    retry: false
  })

  const refreshAll = () => {
    void host.refetch()
    void series.refetch()
    void latest.refetch()
  }

  return { host, series, latest, range, setRange, refreshAll }
}
