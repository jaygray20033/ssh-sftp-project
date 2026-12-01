import { http } from '../axios'
import type { HostMetricsSeries, LatestHostMetrics, MetricsOverview, MetricsRange } from '../types'

export async function getHostMetrics(hostId: string, range: MetricsRange): Promise<HostMetricsSeries> {
  const { data } = await http.get<HostMetricsSeries>(`/hosts/${hostId}/metrics`, { params: { range } })
  return data
}

export async function getLatestHostMetrics(hostId: string): Promise<LatestHostMetrics> {
  const { data } = await http.get<LatestHostMetrics>(`/hosts/${hostId}/metrics/latest`)
  return data
}

export async function getMetricsOverview(): Promise<MetricsOverview> {
  const { data } = await http.get<MetricsOverview>('/metrics/overview')
  return data
}

export const metricsService = { getHostMetrics, getLatestHostMetrics, getMetricsOverview }
