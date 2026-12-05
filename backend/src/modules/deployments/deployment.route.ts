import { Router } from 'express'
import { z } from 'zod/v4'

import { terminalTicketRateLimiterMiddleware, validateParam } from '@common/middlewares'

import DeploymentController from './deployment.controller'

const idParamSchema = z.object({ id: z.uuid() })
const router = Router()

router.get('/:id', validateParam(idParamSchema), DeploymentController.getById)
router.post('/:id/cancel', validateParam(idParamSchema), DeploymentController.cancel)
router.post(
  '/:id/tickets',
  terminalTicketRateLimiterMiddleware,
  validateParam(idParamSchema),
  DeploymentController.createLogTicket
)

export default router
