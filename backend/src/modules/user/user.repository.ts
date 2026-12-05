import type { UserRole } from '@common/constants'

import { User } from '@entities/user.entity'

import AppDataSource from '@databases/data-source'

class UserRepository {
  static getUserById(id: string) {
    return this.userRepo.findOne({ where: { id } })
  }

  static getUserByUsername(username: string) {
    return this.userRepo.findOne({ where: { username } })
  }

  static findPaginated(limit: number, offset: number) {
    return this.userRepo.findAndCount({
      order: { createdAt: 'ASC' },
      take: limit,
      skip: offset
    })
  }

  static countByRole(role: UserRole) {
    return this.userRepo.count({ where: { role } })
  }

  static updateUserRole(id: string, role: UserRole) {
    return this.userRepo.update({ id }, { role })
  }

  static updateUser(id: string, updateData: Partial<Pick<User, 'username' | 'fullName' | 'avatarUrl'>>) {
    return this.userRepo.update({ id }, updateData)
  }

  static getUserWithPassword(id: string) {
    return this.userRepo.createQueryBuilder('user').addSelect('user.password').where('user.id = :id', { id }).getOne()
  }

  static updateUserPassword(id: string, newPassword: string) {
    return this.userRepo.update({ id }, { password: newPassword })
  }

  static softDeleteUser(id: string) {
    return this.userRepo.softDelete({ id })
  }

  private static get userRepo() {
    return AppDataSource.getDataSource().getRepository(User)
  }
}

export default UserRepository
