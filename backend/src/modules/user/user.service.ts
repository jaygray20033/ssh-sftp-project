import bcrypt from 'bcrypt'
import { instanceToPlain } from 'class-transformer'

import { SALT_ROUNDS, USER_ROLE, type UserRole } from '@common/constants'
import { BadRequestError, ConflictError, NotFoundError } from '@common/errors'
import { comparePassword } from '@common/utils/password'

import { recordAudit } from '@modules/audit/audit.bus'
import AuthRepository from '@modules/auth/auth.repository'

import { ListUsersQuery, UpdateUserBody, UpdateUserPasswordBody } from './dto'
import UserRepository from './user.repository'

class UserService {
  static async getUserInfo(id: string) {
    const user = await UserRepository.getUserById(id)
    if (!user) {
      throw new NotFoundError('User not found')
    }

    const plainUser = instanceToPlain(user)

    return plainUser
  }

  static async updateUserInfo(id: string, dto: UpdateUserBody) {
    const user = await UserRepository.getUserById(id)
    if (!user) {
      throw new NotFoundError('User not found')
    }

    const userWithSameUsername = dto.username && (await UserRepository.getUserByUsername(dto.username))
    if (userWithSameUsername && userWithSameUsername.id !== id) {
      throw new ConflictError('Username already taken')
    }

    await UserRepository.updateUser(id, dto)

    const updatedUser = await UserRepository.getUserById(id)
    if (!updatedUser) {
      throw new NotFoundError('User not found')
    }

    const plainUpdatedUser = instanceToPlain(updatedUser)
    return plainUpdatedUser
  }
  static async updateUserPassword(id: string, dto: UpdateUserPasswordBody) {
    const user = await UserRepository.getUserWithPassword(id)
    if (!user) {
      throw new NotFoundError('User not found')
    }

    if (!user.password) {
      throw new BadRequestError('Account does not have a password set')
    }

    const isCurrentPasswordValid = await comparePassword(dto.currentPassword, user.password)
    if (!isCurrentPasswordValid) {
      throw new BadRequestError('Current password is incorrect')
    }
    const newPasswordHash = await bcrypt.hash(dto.newPassword, SALT_ROUNDS)
    await UserRepository.updateUserPassword(id, newPasswordHash)
    await AuthRepository.deleteAllRefreshTokensByUserId(id)
  }

  static async deleteUser(id: string) {
    const result = await UserRepository.softDeleteUser(id)
    if (!result.affected) {
      throw new NotFoundError('User not found')
    }
  }

  static async listUsers(query: ListUsersQuery) {
    const [users, total_count] = await UserRepository.findPaginated(query.limit, query.offset)
    return {
      entries: users.map((u) => instanceToPlain(u)),
      limit: query.limit,
      offset: query.offset,
      total_count
    }
  }

  static async changeUserRole(
    actor: { id: string; email: string },
    targetUserId: string,
    newRole: UserRole,
    ipAddress?: string
  ) {
    const target = await UserRepository.getUserById(targetUserId)
    if (!target) {
      throw new NotFoundError('User not found')
    }

    if (target.role === USER_ROLE.ADMIN && newRole !== USER_ROLE.ADMIN) {
      const adminCount = await UserRepository.countByRole(USER_ROLE.ADMIN)
      if (adminCount <= 1) {
        throw new BadRequestError('Cannot demote the last admin user')
      }
    }

    const previousRole = target.role
    if (previousRole !== newRole) {
      await UserRepository.updateUserRole(targetUserId, newRole)
      // Force refresh token rotation so the updated role takes effect promptly.
      await AuthRepository.deleteAllRefreshTokensByUserId(targetUserId)
      await recordAudit({
        userId: actor.id,
        actorEmail: actor.email,
        action: 'user.role_change',
        targetType: 'user',
        targetId: target.id,
        targetLabel: target.email,
        metadata: { previousRole, newRole },
        ipAddress
      })
    }

    const updated = await UserRepository.getUserById(targetUserId)
    return instanceToPlain(updated)
  }
}

export default UserService
