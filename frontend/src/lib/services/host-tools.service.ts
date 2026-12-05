import { http } from '../axios'
import type {
  CertbotRunResult,
  CronJobItem,
  NginxApplyResult,
  NginxLocation,
  NginxOverviewResponse,
  PaginatedAuditLogs,
  ProvisionPreflightReport,
  ProvisionRunResponse
} from '../types'

export const hostToolsService = {
  // X02: Audit logs
  getAuditLogs: async (params?: {
    limit?: number
    offset?: number
    scope?: 'mine' | 'all'
    action?: string
  }): Promise<PaginatedAuditLogs> => {
    const { data } = await http.get<{ logs: PaginatedAuditLogs }>('/audit-logs', { params })
    return data.logs
  },

  // X03: Nginx & Certbot
  getNginxOverview: async (hostId: string): Promise<NginxOverviewResponse> => {
    const { data } = await http.get<NginxOverviewResponse>(`/hosts/${hostId}/nginx/configs`)
    return data
  },

  readNginxConfig: async (
    hostId: string,
    location: NginxLocation,
    name: string
  ): Promise<{ location: NginxLocation; name: string; content: string }> => {
    const { data } = await http.get<{ location: NginxLocation; name: string; content: string }>(
      `/hosts/${hostId}/nginx/configs/${location}/${encodeURIComponent(name)}`
    )
    return data
  },

  applyNginxConfig: async (
    hostId: string,
    location: NginxLocation,
    name: string,
    body: { content: string; enableSite?: boolean }
  ): Promise<NginxApplyResult> => {
    const { data } = await http.put<NginxApplyResult>(
      `/hosts/${hostId}/nginx/configs/${location}/${encodeURIComponent(name)}`,
      body
    )
    return data
  },

  issueCertbot: async (
    hostId: string,
    body: {
      domains: string[]
      email: string
      mode: 'nginx' | 'webroot'
      webrootPath?: string
      dryRun?: boolean
    }
  ): Promise<CertbotRunResult> => {
    const { data } = await http.post<CertbotRunResult>(`/hosts/${hostId}/nginx/certbot/issue`, body)
    return data
  },

  renewCertbot: async (hostId: string, dryRun = false): Promise<CertbotRunResult> => {
    const { data } = await http.post<CertbotRunResult>(`/hosts/${hostId}/nginx/certbot/renew`, { dryRun })
    return data
  },

  // X04: Cron jobs
  getCronJobs: async (hostId: string): Promise<{ jobs: CronJobItem[] }> => {
    const { data } = await http.get<{ jobs: CronJobItem[] }>(`/hosts/${hostId}/cron`)
    return data
  },

  createCronJob: async (
    hostId: string,
    body: { expression: string; command: string; label?: string | null; enabled?: boolean }
  ): Promise<{ jobs: CronJobItem[] }> => {
    const { data } = await http.post<{ jobs: CronJobItem[] }>(`/hosts/${hostId}/cron`, body)
    return data
  },

  updateCronJob: async (
    hostId: string,
    jobId: string,
    body: { expression?: string; command?: string; label?: string | null; enabled?: boolean }
  ): Promise<{ jobs: CronJobItem[] }> => {
    const { data } = await http.put<{ jobs: CronJobItem[] }>(`/hosts/${hostId}/cron/${encodeURIComponent(jobId)}`, body)
    return data
  },

  deleteCronJob: async (hostId: string, jobId: string): Promise<{ jobs: CronJobItem[] }> => {
    const { data } = await http.delete<{ jobs: CronJobItem[] }>(`/hosts/${hostId}/cron/${encodeURIComponent(jobId)}`)
    return data
  },

  // X05: Server provisioning
  getProvisionPreflight: async (hostId: string): Promise<ProvisionPreflightReport> => {
    const { data } = await http.get<ProvisionPreflightReport>(`/hosts/${hostId}/provision/preflight`)
    return data
  },

  runProvision: async (
    hostId: string,
    body: {
      installBaseTools: boolean
      installDocker: boolean
      installNginx: boolean
      configureFirewall: boolean
      dryRun: boolean
      confirmed: boolean
    }
  ): Promise<ProvisionRunResponse> => {
    const { data } = await http.post<ProvisionRunResponse>(`/hosts/${hostId}/provision/run`, body)
    return data
  }
}
