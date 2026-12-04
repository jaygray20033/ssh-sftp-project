import 'reflect-metadata'
import { IsNull } from 'typeorm'

import { AlertState } from '@common/constants/alert.constant'

import { AlertEvent } from '@entities/alert-event.entity'

import AppDataSource from '@databases/data-source'

import { ListAlertEventsQuery } from './dto'

class AlertEventRepository {
  static findAllByUserId(userId: string, query: ListAlertEventsQuery) {
    const qb = this.repo.createQueryBuilder('event').where('event.userId = :userId', { userId })

    if (query.state) {
      qb.andWhere('event.state = :state', { state: query.state })
    }
    if (query.hostId) {
      qb.andWhere('event.hostId = :hostId', { hostId: query.hostId })
    }
    if (query.ruleId) {
      qb.andWhere('event.ruleId = :ruleId', { ruleId: query.ruleId })
    }

    return qb.orderBy('event.startedAt', 'DESC').take(query.limit).skip(query.offset).getManyAndCount()
  }

  static findOpenForRuleAndHost(ruleId: string, hostId: string): Promise<AlertEvent | null> {
    return this.repo.findOne({
      where: { ruleId, hostId, state: AlertState.FIRING, resolvedAt: IsNull() },
      order: { startedAt: 'DESC' }
    })
  }

  static findOpenForHttpMonitor(httpMonitorId: string, metric: string): Promise<AlertEvent | null> {
    return this.repo.findOne({
      where: { httpMonitorId, metric, state: AlertState.FIRING, resolvedAt: IsNull() },
      order: { startedAt: 'DESC' }
    })
  }

  static findOpenById(id: string): Promise<AlertEvent | null> {
    return this.repo.findOne({
      where: { id, state: AlertState.FIRING, resolvedAt: IsNull() }
    })
  }

  static findOpenByRuleId(ruleId: string, userId: string): Promise<AlertEvent[]> {
    return this.repo.find({
      where: { ruleId, userId, state: AlertState.FIRING, resolvedAt: IsNull() }
    })
  }

  static create(data: Partial<AlertEvent>): Promise<AlertEvent> {
    return this.repo.save(this.repo.create(data))
  }

  static async resolve(id: string, resolvedAt: Date): Promise<AlertEvent | null> {
    await this.repo.update({ id }, { state: AlertState.RESOLVED, resolvedAt })
    return this.repo.findOne({ where: { id } })
  }

  private static get repo() {
    return AppDataSource.getDataSource().getRepository(AlertEvent)
  }
}

export default AlertEventRepository
