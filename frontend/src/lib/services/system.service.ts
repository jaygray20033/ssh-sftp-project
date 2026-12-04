import { http } from '../axios'
import type { ServiceStatusInfo, SystemSnapshot } from '../types'

export async function getSystemSnapshot(hostId: string): Promise<SystemSnapshot> {
  const { data } = await http.get<SystemSnapshot>(`/hosts/${hostId}/system/snapshot`)
  return data
}

export async function getServiceStatus(hostId: string, unit: string): Promise<ServiceStatusInfo> {
  const { data } = await http.get<{ service: ServiceStatusInfo }>(`/hosts/${hostId}/system/service-status`, {
    params: { unit }
  })
  return data.service
}

export const systemService = {
  getSystemSnapshot,
  getServiceStatus
}
