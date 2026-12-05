import CronService from './cron.service'

import type { CreateCronJobBody, UpdateCronJobBody } from './dto/cron.dto'
import type { Request, Response } from 'express'

class CronController {
  static async listJobs(req: Request, res: Response): Promise<void> {
    const data = await CronService.listJobs(req.user!.id, String(req.params.id))
    res.ok(data)
  }

  static async createJob(req: Request, res: Response): Promise<void> {
    const data = await CronService.createJob(req.user!, String(req.params.id), req.body as CreateCronJobBody, req.ip)
    res.created(data, { message: 'Cron job added' })
  }

  static async updateJob(req: Request, res: Response): Promise<void> {
    const data = await CronService.updateJob(
      req.user!,
      String(req.params.id),
      String(req.params.jobId),
      req.body as UpdateCronJobBody,
      req.ip
    )
    res.ok(data, { message: 'Cron job updated' })
  }

  static async deleteJob(req: Request, res: Response): Promise<void> {
    const data = await CronService.deleteJob(req.user!, String(req.params.id), String(req.params.jobId), req.ip)
    res.ok(data, { message: 'Cron job removed' })
  }
}

export default CronController
