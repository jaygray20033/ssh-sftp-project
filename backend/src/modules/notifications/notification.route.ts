import { Router } from 'express'
import { z } from 'zod/v4'

import { notificationTestRateLimiterMiddleware, validateBody, validateParam } from '@common/middlewares'

import { CreateNotificationChannelBodySchema, UpdateNotificationChannelBodySchema } from './dto'
import NotificationController from './notification.controller'

const idParamSchema = z.object({ id: z.uuid() })
const router = Router()

router.get('/', NotificationController.getChannels)
router.get('/:id', validateParam(idParamSchema), NotificationController.getChannelById)
router.post('/', validateBody(CreateNotificationChannelBodySchema), NotificationController.createChannel)
router.patch(
  '/:id',
  validateParam(idParamSchema),
  validateBody(UpdateNotificationChannelBodySchema),
  NotificationController.updateChannel
)
router.delete('/:id', validateParam(idParamSchema), NotificationController.deleteChannel)
router.post(
  '/:id/test',
  notificationTestRateLimiterMiddleware,
  validateParam(idParamSchema),
  NotificationController.testChannel
)

export default router
