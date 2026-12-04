import { Router } from 'express'
import { z } from 'zod/v4'

import { sshTestRateLimiterMiddleware, validateBody, validateParam } from '@common/middlewares'

import { CreateHttpMonitorBodySchema, UpdateHttpMonitorBodySchema } from './dto'
import HttpMonitorController from './http-monitor.controller'

const idParamSchema = z.object({ id: z.uuid() })
const router = Router()

router.get('/', HttpMonitorController.getMonitors)
router.get('/:id', validateParam(idParamSchema), HttpMonitorController.getMonitorById)
router.post('/', validateBody(CreateHttpMonitorBodySchema), HttpMonitorController.createMonitor)
router.patch(
  '/:id',
  validateParam(idParamSchema),
  validateBody(UpdateHttpMonitorBodySchema),
  HttpMonitorController.updateMonitor
)
router.delete('/:id', validateParam(idParamSchema), HttpMonitorController.deleteMonitor)
router.post('/:id/check', sshTestRateLimiterMiddleware, validateParam(idParamSchema), HttpMonitorController.checkNow)

export default router
