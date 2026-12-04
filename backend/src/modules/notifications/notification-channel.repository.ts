import 'reflect-metadata'

import { NotificationChannel } from '@entities/notification-channel.entity'

import AppDataSource from '@databases/data-source'

class NotificationChannelRepository {
  static findByIdAndUserId(id: string, userId: string) {
    return this.repo.findOne({ where: { id, userId } })
  }

  static findAllByUserId(userId: string) {
    return this.repo.find({
      where: { userId },
      order: { createdAt: 'DESC' }
    })
  }

  static findEnabledByUserId(userId: string) {
    return this.repo.find({
      where: { userId, enabled: true },
      order: { createdAt: 'ASC' }
    })
  }

  static create(data: Partial<NotificationChannel>) {
    return this.repo.save(this.repo.create(data))
  }

  static async update(id: string, userId: string, data: Partial<NotificationChannel>) {
    await this.repo.update({ id, userId }, data)
  }

  static async delete(id: string, userId: string) {
    await this.repo.delete({ id, userId })
  }

  private static get repo() {
    return AppDataSource.getDataSource().getRepository(NotificationChannel)
  }
}

export default NotificationChannelRepository
