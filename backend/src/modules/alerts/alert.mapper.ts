import { AlertMetric, AlertOperator, AlertState } from '@common/constants/alert.constant'

import type { AlertEvent } from '@entities/alert-event.entity'
import type { AlertRule } from '@entities/alert-rule.entity'

export interface AlertRuleResponse {
  id: string
  name: string
  hostId: string | null
  metric: AlertMetric
  operator: AlertOperator
  threshold: number
  forSeconds: number
  cooldownSec: number
  enabled: boolean
  createdAt: Date
  updatedAt: Date
}

export interface AlertEventResponse {
  id: string
  ruleId: string | null
  hostId: string | null
  httpMonitorId?: string | null
  hostLabel: string
  metric: string
  state: AlertState
  value: number
  threshold: number
  startedAt: Date
  resolvedAt: Date | null
  createdAt: Date
}

export const toAlertRuleResponse = (rule: AlertRule): AlertRuleResponse => ({
  id: rule.id,
  name: rule.name,
  hostId: rule.hostId,
  metric: rule.metric,
  operator: rule.operator,
  threshold: Number(rule.threshold),
  forSeconds: rule.forSeconds,
  cooldownSec: rule.cooldownSec,
  enabled: rule.enabled,
  createdAt: rule.createdAt,
  updatedAt: rule.updatedAt
})

export const toAlertEventResponse = (event: AlertEvent & { httpMonitorId?: string | null }): AlertEventResponse => ({
  id: event.id,
  ruleId: event.ruleId,
  hostId: event.hostId,
  ...(event.httpMonitorId !== undefined ? { httpMonitorId: event.httpMonitorId } : {}),
  hostLabel: event.hostLabel,
  metric: event.metric,
  state: event.state,
  value: Number(event.value),
  threshold: Number(event.threshold),
  startedAt: event.startedAt,
  resolvedAt: event.resolvedAt,
  createdAt: event.createdAt
})
