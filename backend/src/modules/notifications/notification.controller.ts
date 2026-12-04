import { Request, Response } from 'express'

import { CreateNotificationChannelBody, UpdateNotificationChannelBody } from './dto'
import NotificationService from './notification.service'

class NotificationController {
  static async getChannels(req: Request, res: Response) {
    const channels = await NotificationService.getChannels(req.user!.id)
    return res.ok({ channels }, { message: 'Notification channels retrieved successfully' })
  }

  static async getChannelById(req: Request, res: Response) {
    const channel = await NotificationService.getChannelById(req.params.id as string, req.user!.id)
    return res.ok({ channel }, { message: 'Notification channel retrieved successfully' })
  }

  static async createChannel(req: Request, res: Response) {
    const channel = await NotificationService.createChannel(req.body as CreateNotificationChannelBody, req.user!.id)
    return res.created({ channel }, { message: 'Notification channel created successfully' })
  }

  static async updateChannel(req: Request, res: Response) {
    const channel = await NotificationService.updateChannel(
      req.params.id as string,
      req.user!.id,
      req.body as UpdateNotificationChannelBody
    )
    return res.ok({ channel }, { message: 'Notification channel updated successfully' })
  }

  static async deleteChannel(req: Request, res: Response) {
    await NotificationService.deleteChannel(req.params.id as string, req.user!.id)
    return res.ok(null, { message: 'Notification channel deleted successfully' })
  }

  static async testChannel(req: Request, res: Response) {
    const result = await NotificationService.testChannel(req.params.id as string, req.user!.id)
    return res.ok(result, { message: 'Test notification sent successfully' })
  }
}

export default NotificationController
