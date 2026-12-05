import { Router } from 'express'

import { validateQuery } from '@common/middlewares'

import AuditController from './audit.controller'
import { ListAuditLogsQuerySchema } from './dto/audit.dto'

const router = Router()

router.get('/', validateQuery(ListAuditLogsQuerySchema), AuditController.getAuditLogs)

export default router
