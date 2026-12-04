import 'reflect-metadata'

import { AlertRule } from '@entities/alert-rule.entity'

import AppDataSource from '@databases/data-source'

import { ListAlertRulesQuery } from './dto'

class AlertRuleRepository {
  static findByIdAndUserId(id: string, userId: string) {
    return this.repo.findOne({ where: { id, userId } })
  }

  static findAllByUserId(userId: string, query: ListAlertRulesQuery) {
    const qb = this.repo.createQueryBuilder('rule').where('rule.userId = :userId', { userId })
    if (query.hostId) {
      qb.andWhere('(rule.hostId = :hostId OR rule.hostId IS NULL)', { hostId: query.hostId })
    }
    return qb.orderBy('rule.createdAt', 'DESC').take(query.limit).skip(query.offset).getManyAndCount()
  }

  /** Enabled rules belonging to the host owner that match either all hosts (`hostId IS NULL`) or this specific host. */
  static findMatchingEnabled(userId: string, hostId: string): Promise<AlertRule[]> {
    return this.repo
      .createQueryBuilder('rule')
      .where('rule.userId = :userId', { userId })
      .andWhere('rule.enabled = true')
      .andWhere('(rule.hostId IS NULL OR rule.hostId = :hostId)', { hostId })
      .getMany()
  }

  static create(data: Partial<AlertRule>) {
    return this.repo.save(this.repo.create(data))
  }

  static async update(id: string, userId: string, data: Partial<AlertRule>) {
    await this.repo.update({ id, userId }, data)
  }

  static async delete(id: string, userId: string) {
    await this.repo.delete({ id, userId })
  }

  private static get repo() {
    return AppDataSource.getDataSource().getRepository(AlertRule)
  }
}

export default AlertRuleRepository
