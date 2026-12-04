import { Router } from 'express'

import { terminalTicketRateLimiterMiddleware, validateBody } from '@common/middlewares'

import { CreateLogTicketBodySchema } from './dto'
import LogController from './log.controller'

const router = Router()

router.post(
  '/tickets',
  terminalTicketRateLimiterMiddleware,
  validateBody(CreateLogTicketBodySchema),
  LogController.createTicket
)

export default router
