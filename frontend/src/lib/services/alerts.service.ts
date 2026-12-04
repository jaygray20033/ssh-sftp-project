import { http } from '../axios'
import type {
  AlertRule,
  AlertState,
  CreateAlertRuleRequest,
  PaginatedAlertEvents,
  PaginatedAlertRules,
  UpdateAlertRuleRequest
} from '../types'

export async function getAlertRules(params?: {
  limit?: number
  offset?: number
  hostId?: string
}): Promise<PaginatedAlertRules> {
  const { data } = await http.get<{ rules: PaginatedAlertRules }>('/alert-rules', { params })
  return data.rules
}

export async function createAlertRule(body: CreateAlertRuleRequest): Promise<AlertRule> {
  const { data } = await http.post<{ rule: AlertRule }>('/alert-rules', body)
  return data.rule
}

export async function updateAlertRule(id: string, body: UpdateAlertRuleRequest): Promise<AlertRule> {
  const { data } = await http.patch<{ rule: AlertRule }>(`/alert-rules/${id}`, body)
  return data.rule
}

export async function deleteAlertRule(id: string): Promise<void> {
  await http.delete(`/alert-rules/${id}`)
}

export async function getAlertEvents(params?: {
  limit?: number
  offset?: number
  state?: AlertState
  hostId?: string
  ruleId?: string
}): Promise<PaginatedAlertEvents> {
  const { data } = await http.get<{ events: PaginatedAlertEvents }>('/alert-events', { params })
  return data.events
}

export const alertsService = {
  getAlertRules,
  createAlertRule,
  updateAlertRule,
  deleteAlertRule,
  getAlertEvents
}
