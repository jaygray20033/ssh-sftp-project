import { LessThan, MoreThan } from 'typeorm'

import env from '@common/config/env'

import { HostMetric } from '@entities/host-metric.entity'

import AppDataSource from '@databases/data-source'

class HostMetricRepository {
  static saveMany(samples: Partial<HostMetric>[]) {
    const rows = samples.map((sample) => this.repo.create(sample))
    return this.repo.save(rows)
  }

  // Samples newer than the given date (used by the API in M03).
  static findSince(hostId: string, since: Date) {
    return this.repo.find({
      where: { hostId, collectedAt: MoreThan(since) },
      order: { collectedAt: 'ASC' }
    })
  }

  // Newest sample of one host (M03 latest endpoint).
  static findLatest(hostId: string) {
    return this.repo.findOne({ where: { hostId }, order: { collectedAt: 'DESC' } })
  }

  // Newest sample per host in one query (Postgres DISTINCT ON) for the overview.
  static findLatestByHostIds(hostIds: string[]): Promise<HostMetric[]> {
    if (hostIds.length === 0) return Promise.resolve([])
    return this.repo
      .createQueryBuilder('metric')
      .distinctOn(['metric.hostId'])
      .where('metric.hostId IN (:...hostIds)', { hostIds })
      .orderBy('metric.hostId')
      .addOrderBy('metric.collectedAt', 'DESC')
      .getMany()
  }

  // Delete everything older than the retention window. Returns the deleted count.
  static async purgeExpired(retentionDays = env.METRICS_RETENTION_DAYS): Promise<number> {
    const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000)
    const result = await this.repo.delete({ collectedAt: LessThan(cutoff) })
    return result.affected ?? 0
  }

  private static get repo() {
    return AppDataSource.getDataSource().getRepository(HostMetric)
  }
}

export default HostMetricRepository
