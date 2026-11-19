import { Request, Response } from 'express'

import { MetricsRangeQuerySchema } from './dto'
import MetricsService from './metrics.service'

class MetricsController {
  static async getSeries(req: Request, res: Response) {
    const { range } = MetricsRangeQuerySchema.parse(req.query)
    const metrics = await MetricsService.getSeries(req.params.id as string, req.user!.id, range)
    return res.ok(metrics, { message: 'Host metrics retrieved successfully' })
  }

  static async getLatest(req: Request, res: Response) {
    const latest = await MetricsService.getLatest(req.params.id as string, req.user!.id)
    return res.ok(latest, { message: 'Latest host metrics retrieved successfully' })
  }

  static async getOverview(req: Request, res: Response) {
    const overview = await MetricsService.getOverview(req.user!.id)
    return res.ok(overview, { message: 'Metrics overview retrieved successfully' })
  }
}

export default MetricsController
