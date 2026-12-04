import 'reflect-metadata'

import { HttpMonitor } from '@entities/http-monitor.entity'

import AppDataSource from '@databases/data-source'

class HttpMonitorRepository {
  static findByIdAndUserId(id: string, userId: string) {
    return this.repo.findOne({ where: { id, userId } })
  }

  static findAllByUserId(userId: string) {
    return this.repo.find({
      where: { userId },
      order: { createdAt: 'DESC' }
    })
  }

  static findAllEnabled() {
    return this.repo.find({
      where: { enabled: true }
    })
  }

  static create(data: Partial<HttpMonitor>) {
    return this.repo.save(this.repo.create(data))
  }

  static async update(id: string, userId: string, data: Partial<HttpMonitor>) {
    await this.repo.update({ id, userId }, data)
  }

  static async updateCheckResult(id: string, data: Partial<HttpMonitor>) {
    await this.repo.update({ id }, data)
  }

  static async delete(id: string, userId: string) {
    await this.repo.delete({ id, userId })
  }

  private static get repo() {
    return AppDataSource.getDataSource().getRepository(HttpMonitor)
  }
}

export default HttpMonitorRepository
