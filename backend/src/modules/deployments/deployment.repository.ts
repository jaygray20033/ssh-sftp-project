import 'reflect-metadata'
import { In } from 'typeorm'

import { DeploymentStatus } from '@common/constants/deploy.constant'

import { Deployment } from '@entities/deployment.entity'

import AppDataSource from '@databases/data-source'

class DeploymentRepository {
  static findByIdAndUserId(id: string, userId: string) {
    return this.repo.findOne({ where: { id, userId } })
  }

  static findByProjectIdAndUserId(projectId: string, userId: string, limit = 20, offset = 0) {
    return this.repo.findAndCount({
      where: { projectId, userId },
      order: { startedAt: 'DESC' },
      take: limit,
      skip: offset
    })
  }

  static async findLatestByProjectIds(projectIds: string[]): Promise<Map<string, Deployment>> {
    const result = new Map<string, Deployment>()
    if (projectIds.length === 0) return result

    const rows = await this.repo
      .createQueryBuilder('d')
      .distinctOn(['d.projectId'])
      .where('d.projectId IN (:...projectIds)', { projectIds })
      .orderBy('d.projectId', 'ASC')
      .addOrderBy('d.startedAt', 'DESC')
      .getMany()

    for (const row of rows) {
      result.set(row.projectId, row)
    }
    return result
  }

  static findIncomplete(): Promise<Deployment[]> {
    return this.repo.find({
      where: { status: In([DeploymentStatus.QUEUED, DeploymentStatus.RUNNING]) }
    })
  }

  static create(data: Partial<Deployment>): Promise<Deployment> {
    return this.repo.save(this.repo.create(data))
  }

  static async update(id: string, data: Partial<Deployment>): Promise<void> {
    await this.repo.update({ id }, data)
  }

  private static get repo() {
    return AppDataSource.getDataSource().getRepository(Deployment)
  }
}

export default DeploymentRepository
