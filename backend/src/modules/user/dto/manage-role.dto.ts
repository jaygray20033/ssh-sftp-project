import { z } from 'zod/v4'

import { USER_ROLES } from '@common/constants'

export const ListUsersQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0)
})

export const UpdateUserRoleBodySchema = z
  .object({
    role: z.enum(USER_ROLES)
  })
  .strict()

export type ListUsersQuery = z.infer<typeof ListUsersQuerySchema>
export type UpdateUserRoleBody = z.infer<typeof UpdateUserRoleBodySchema>
