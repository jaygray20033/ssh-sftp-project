import { http } from '../axios'
import type { CreateHttpMonitorRequest, HttpMonitor, UpdateHttpMonitorRequest } from '../types'

export async function getHttpMonitors(): Promise<HttpMonitor[]> {
  const { data } = await http.get<{ monitors: HttpMonitor[] }>('/http-monitors')
  return data.monitors
}

export async function createHttpMonitor(body: CreateHttpMonitorRequest): Promise<HttpMonitor> {
  const { data } = await http.post<{ monitor: HttpMonitor }>('/http-monitors', body)
  return data.monitor
}

export async function updateHttpMonitor(id: string, body: UpdateHttpMonitorRequest): Promise<HttpMonitor> {
  const { data } = await http.patch<{ monitor: HttpMonitor }>(`/http-monitors/${id}`, body)
  return data.monitor
}

export async function deleteHttpMonitor(id: string): Promise<void> {
  await http.delete(`/http-monitors/${id}`)
}

export async function checkHttpMonitor(id: string): Promise<HttpMonitor> {
  const { data } = await http.post<{ monitor: HttpMonitor }>(`/http-monitors/${id}/check`)
  return data.monitor
}

export const httpMonitorsService = {
  getHttpMonitors,
  createHttpMonitor,
  updateHttpMonitor,
  deleteHttpMonitor,
  checkHttpMonitor
}
