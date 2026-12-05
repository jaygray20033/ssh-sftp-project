import { Router } from 'express'

import { AuthMiddleware, validateBody, validateQuery } from '@common/middlewares'

import {
  ListUsersQuerySchema,
  UpdateUserBodySchema,
  UpdateUserPasswordBodySchema,
  UpdateUserRoleBodySchema
} from './dto'
import UserController from './user.controller'

const router = Router()

router.get('/me', UserController.getUserInfo)
router.patch('/me', validateBody(UpdateUserBodySchema), UserController.updateUserInfo)
router.patch('/me/password', validateBody(UpdateUserPasswordBodySchema), UserController.updateUserPassword)
router.delete('/me', UserController.deleteUser)

// X02: Admin user role management
router.get('/', AuthMiddleware.requireAdmin, validateQuery(ListUsersQuerySchema), UserController.listUsers)
router.patch(
  '/:id/role',
  AuthMiddleware.requireAdmin,
  validateBody(UpdateUserRoleBodySchema),
  UserController.updateUserRole
)

export default router
