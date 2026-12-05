import { Router } from 'express'

import { AuthMiddleware, validateBody } from '@common/middlewares'

import { RunProvisionBodySchema } from './dto/provision.dto'
import ProvisionController from './provision.controller'

const router = Router()

router.get('/:id/provision/preflight', ProvisionController.preflight)
router.post(
  '/:id/provision/run',
  AuthMiddleware.requireOperator,
  validateBody(RunProvisionBodySchema),
  ProvisionController.run
)

export default router
