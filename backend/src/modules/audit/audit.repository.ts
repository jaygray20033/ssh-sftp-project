import type { AuditAction } from '@common/constants/audit.constant'

import { AuditLog } from '@entities/audit-log.entity'

import AppDataSource from '@databases/data-source'

export interface FindAuditLogsOptions {
  userId?: string
  action?: AuditAction
  limit: number
  offset: number
}

class AuditRepository {
  private static get repo() {
    return AppDataSource.getDataSource().getRepository(AuditLog)
  }

  static async create(data: Partial<AuditLog>): Promise<AuditLog> {
    const entity = this.repo.create(data)
    return this.repo.save(entity)
  }

  static async findPaginated(opts: FindAuditLogsOptions): Promise<[AuditLog[], number]> {
    const qb = this.repo.createQueryBuilder('audit').orderBy('audit.createdAt', 'DESC')

    if (opts.userId) {
      qb.andWhere('audit.userId = :userId', { userId: opts.userId })
    }
    if (opts.action) {
      qb.andWhere('audit.action = :action', { action: opts.action })
    }

    qb.skip(opts.offset).take(opts.limit)
    return qb.getManyAndCount()
  }
}

export default AuditRepository
