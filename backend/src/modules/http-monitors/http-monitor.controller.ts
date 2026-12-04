import { Request, Response } from 'express'

import { CreateHttpMonitorBody, UpdateHttpMonitorBody } from './dto'
import HttpMonitorService from './http-monitor.service'

class HttpMonitorController {
  static async getMonitors(req: Request, res: Response) {
    const monitors = await HttpMonitorService.getMonitors(req.user!.id)
    return res.ok({ monitors }, { message: 'HTTP monitors retrieved successfully' })
  }

  static async getMonitorById(req: Request, res: Response) {
    const monitor = await HttpMonitorService.getMonitorById(req.params.id as string, req.user!.id)
    return res.ok({ monitor }, { message: 'HTTP monitor retrieved successfully' })
  }

  static async createMonitor(req: Request, res: Response) {
    const monitor = await HttpMonitorService.createMonitor(req.body as CreateHttpMonitorBody, req.user!.id)
    return res.created({ monitor }, { message: 'HTTP monitor created successfully' })
  }

  static async updateMonitor(req: Request, res: Response) {
    const monitor = await HttpMonitorService.updateMonitor(
      req.params.id as string,
      req.user!.id,
      req.body as UpdateHttpMonitorBody
    )
    return res.ok({ monitor }, { message: 'HTTP monitor updated successfully' })
  }

  static async deleteMonitor(req: Request, res: Response) {
    await HttpMonitorService.deleteMonitor(req.params.id as string, req.user!.id)
    return res.ok(null, { message: 'HTTP monitor deleted successfully' })
  }

  static async checkNow(req: Request, res: Response) {
    const monitor = await HttpMonitorService.checkNow(req.params.id as string, req.user!.id)
    return res.ok({ monitor }, { message: 'HTTP monitor checked successfully' })
  }
}

export default HttpMonitorController
