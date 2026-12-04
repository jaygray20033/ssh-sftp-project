import { Router } from 'express'
import { z } from 'zod/v4'

import { sshTestRateLimiterMiddleware, validateParam, validateQuery } from '@common/middlewares'

import { ServiceUnitQuerySchema } from './dto'
import SystemController from './system.controller'

const hostIdParam = z.object({ id: z.uuid() })
const router = Router()

router.get(
  '/:id/system/snapshot',
  sshTestRateLimiterMiddleware,
  validateParam(hostIdParam),
  SystemController.getSnapshot
)
router.get(
  '/:id/system/processes',
  sshTestRateLimiterMiddleware,
  validateParam(hostIdParam),
  SystemController.getProcesses
)
router.get('/:id/system/ports', sshTestRateLimiterMiddleware, validateParam(hostIdParam), SystemController.getPorts)
router.get(
  '/:id/system/containers',
  sshTestRateLimiterMiddleware,
  validateParam(hostIdParam),
  SystemController.getContainers
)
router.get(
  '/:id/system/service-status',
  sshTestRateLimiterMiddleware,
  validateParam(hostIdParam),
  validateQuery(ServiceUnitQuerySchema),
  SystemController.getServiceStatus
)

export default router
