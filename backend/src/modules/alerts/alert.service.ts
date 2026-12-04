import { AlertMetric, AlertOperator } from '@common/constants/alert.constant'
import { NotFoundError } from '@common/errors'
import { Paginated } from '@common/types'

import HostService from '@modules/hosts/host.service'

import type { AlertRule } from '@entities/alert-rule.entity'

import AlertEventRepository from './alert-event.repository'
import AlertRuleRepository from './alert-rule.repository'
import AlertEvaluatorService from './alert.evaluator'
import { AlertEventResponse, AlertRuleResponse, toAlertEventResponse, toAlertRuleResponse } from './alert.mapper'
import { CreateAlertRuleBody, ListAlertEventsQuery, ListAlertRulesQuery, UpdateAlertRuleBody } from './dto'

const defaultRuleName = (metric: AlertMetric, operator: AlertOperator, threshold: number): string => {
  if (metric === AlertMetric.DOWN) return 'Host down'
  const symbols: Record<AlertOperator, string> = {
    [AlertOperator.GT]: '>',
    [AlertOperator.GTE]: '>=',
    [AlertOperator.LT]: '<',
    [AlertOperator.LTE]: '<=',
    [AlertOperator.EQ]: '='
  }
  return `${metric.toUpperCase()} ${symbols[operator]} ${threshold}`
}

class AlertService {
  static async getRules(userId: string, query: ListAlertRulesQuery): Promise<Paginated<AlertRuleResponse>> {
    const [rules, total_count] = await AlertRuleRepository.findAllByUserId(userId, query)
    return { entries: rules.map(toAlertRuleResponse), limit: query.limit, offset: query.offset, total_count }
  }

  static async getRuleById(id: string, userId: string): Promise<AlertRuleResponse> {
    return toAlertRuleResponse(await this.getOwnedRule(id, userId))
  }

  static async createRule(dto: CreateAlertRuleBody, userId: string): Promise<AlertRuleResponse> {
    if (dto.hostId) {
      await HostService.getOwnedHost(dto.hostId, userId)
    }

    const threshold = dto.metric === AlertMetric.DOWN ? 1 : dto.threshold
    const operator = dto.metric === AlertMetric.DOWN ? AlertOperator.EQ : dto.operator
    const name = dto.name?.trim() || defaultRuleName(dto.metric, operator, threshold)

    const rule = await AlertRuleRepository.create({
      name,
      hostId: dto.hostId ?? null,
      metric: dto.metric,
      operator,
      threshold,
      forSeconds: dto.forSeconds,
      cooldownSec: dto.cooldownSec,
      enabled: dto.enabled,
      userId
    })

    return toAlertRuleResponse(rule)
  }

  static async updateRule(id: string, userId: string, dto: UpdateAlertRuleBody): Promise<AlertRuleResponse> {
    const current = await this.getOwnedRule(id, userId)

    if (dto.hostId) {
      await HostService.getOwnedHost(dto.hostId, userId)
    }

    const data: Partial<AlertRule> = {}
    if (dto.name !== undefined) data.name = dto.name
    if (dto.hostId !== undefined) data.hostId = dto.hostId
    if (dto.metric !== undefined) data.metric = dto.metric
    if (dto.operator !== undefined) data.operator = dto.operator
    if (dto.threshold !== undefined) data.threshold = dto.threshold
    if (dto.forSeconds !== undefined) data.forSeconds = dto.forSeconds
    if (dto.cooldownSec !== undefined) data.cooldownSec = dto.cooldownSec
    if (dto.enabled !== undefined) data.enabled = dto.enabled

    if (Object.keys(data).length > 0) {
      await AlertRuleRepository.update(id, userId, data)
    }

    // When disabling a rule, resolve any currently firing events so they do not stay stuck.
    if (dto.enabled === false && current.enabled) {
      const openEvents = await AlertEventRepository.findOpenByRuleId(id, userId)
      const now = new Date()
      for (const open of openEvents) {
        await AlertEventRepository.resolve(open.id, now)
      }
      AlertEvaluatorService.clearRuleState(id)
    }

    return this.getRuleById(id, userId)
  }

  static async deleteRule(id: string, userId: string): Promise<void> {
    await this.getOwnedRule(id, userId)
    AlertEvaluatorService.clearRuleState(id)
    await AlertRuleRepository.delete(id, userId)
  }

  static async getEvents(userId: string, query: ListAlertEventsQuery): Promise<Paginated<AlertEventResponse>> {
    const [events, total_count] = await AlertEventRepository.findAllByUserId(userId, query)
    return { entries: events.map(toAlertEventResponse), limit: query.limit, offset: query.offset, total_count }
  }

  static async getOwnedRule(id: string, userId: string): Promise<AlertRule> {
    const rule = await AlertRuleRepository.findByIdAndUserId(id, userId)
    if (!rule) throw new NotFoundError('Alert rule not found')
    return rule
  }
}

export default AlertService
