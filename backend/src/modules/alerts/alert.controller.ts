import { Request, Response } from 'express'

import AlertService from './alert.service'
import { CreateAlertRuleBody, ListAlertEventsQuerySchema, ListAlertRulesQuerySchema, UpdateAlertRuleBody } from './dto'

class AlertController {
  static async getRules(req: Request, res: Response) {
    const query = ListAlertRulesQuerySchema.parse(req.query)
    const rules = await AlertService.getRules(req.user!.id, query)
    return res.ok({ rules }, { message: 'Alert rules retrieved successfully' })
  }

  static async getRuleById(req: Request, res: Response) {
    const rule = await AlertService.getRuleById(req.params.id as string, req.user!.id)
    return res.ok({ rule }, { message: 'Alert rule retrieved successfully' })
  }

  static async createRule(req: Request, res: Response) {
    const rule = await AlertService.createRule(req.body as CreateAlertRuleBody, req.user!.id)
    return res.created({ rule }, { message: 'Alert rule created successfully' })
  }

  static async updateRule(req: Request, res: Response) {
    const rule = await AlertService.updateRule(req.params.id as string, req.user!.id, req.body as UpdateAlertRuleBody)
    return res.ok({ rule }, { message: 'Alert rule updated successfully' })
  }

  static async deleteRule(req: Request, res: Response) {
    await AlertService.deleteRule(req.params.id as string, req.user!.id)
    return res.ok(null, { message: 'Alert rule deleted successfully' })
  }

  static async getEvents(req: Request, res: Response) {
    const query = ListAlertEventsQuerySchema.parse(req.query)
    const events = await AlertService.getEvents(req.user!.id, query)
    return res.ok({ events }, { message: 'Alert events retrieved successfully' })
  }
}

export default AlertController
