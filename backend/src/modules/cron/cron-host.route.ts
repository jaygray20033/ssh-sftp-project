import { Router } from 'express'

import { AuthMiddleware, validateBody } from '@common/middlewares'

import CronController from './cron.controller'
import { CreateCronJobBodySchema, UpdateCronJobBodySchema } from './dto/cron.dto'

const router = Router()

router.get('/:id/cron', CronController.listJobs)
router.post(
  '/:id/cron',
  AuthMiddleware.requireOperator,
  validateBody(CreateCronJobBodySchema),
  CronController.createJob
)
router.put(
  '/:id/cron/:jobId',
  AuthMiddleware.requireOperator,
  validateBody(UpdateCronJobBodySchema),
  CronController.updateJob
)
router.delete('/:id/cron/:jobId', AuthMiddleware.requireOperator, CronController.deleteJob)

export default router
