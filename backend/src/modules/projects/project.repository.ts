import 'reflect-metadata'

import { Project } from '@entities/project.entity'

import AppDataSource from '@databases/data-source'

import { ListProjectsQuery } from './dto'

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`)

class ProjectRepository {
  static findByIdAndUserId(id: string, userId: string) {
    return this.repo.findOne({ where: { id, userId } })
  }

  // Used ONLY by the HMAC-authenticated GitHub webhook endpoint (D09).
  static findById(id: string) {
    return this.repo.findOne({ where: { id } })
  }

  static findByUserIdAndName(userId: string, name: string) {
    return this.repo.findOne({ where: { userId, name } })
  }

  static findByHostIdAndUserId(hostId: string, userId: string) {
    return this.repo.find({ where: { hostId, userId } })
  }

  static findAllByUserId(userId: string, query: ListProjectsQuery) {
    const qb = this.repo.createQueryBuilder('project').where('project.userId = :userId', { userId })

    if (query.hostId) {
      qb.andWhere('project.hostId = :hostId', { hostId: query.hostId })
    }
    if (query.search) {
      qb.andWhere(
        `(project.name ILIKE :search ESCAPE '\\' OR project.repoUrl ILIKE :search ESCAPE '\\' OR project.deployPath ILIKE :search ESCAPE '\\')`,
        { search: `%${escapeLike(query.search)}%` }
      )
    }

    return qb.orderBy('project.createdAt', 'DESC').take(query.limit).skip(query.offset).getManyAndCount()
  }

  static create(data: Partial<Project>) {
    return this.repo.save(this.repo.create(data))
  }

  static async update(id: string, userId: string, data: Partial<Project>) {
    await this.repo.update({ id, userId }, data)
  }

  static async updateCurrentRelease(id: string, currentRelease: string | null) {
    await this.repo.update({ id }, { currentRelease })
  }

  static async delete(id: string, userId: string) {
    await this.repo.delete({ id, userId })
  }

  private static get repo() {
    return AppDataSource.getDataSource().getRepository(Project)
  }
}

export default ProjectRepository
