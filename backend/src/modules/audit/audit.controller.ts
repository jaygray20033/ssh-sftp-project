import type { UserRole } from '@common/constants'

import AuditService from './audit.service'
import { ListAuditLogsQuerySchema } from './dto/audit.dto'

import type { Request, Response } from 'express'

class AuditController {
  static async getAuditLogs(req: Request, res: Response): Promise<void> {
    const query = ListAuditLogsQuerySchema.parse(req.query)
    const logs = await AuditService.listAuditLogs({ id: req.user!.id, role: req.user!.role as UserRole }, query)
    res.ok({ logs })
  }
}

export default AuditController
