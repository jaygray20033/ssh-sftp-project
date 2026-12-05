import { Request, Response } from 'express'

import GitHubWebhookService from './github-webhook.service'

class GitHubWebhookController {
  static async receive(req: Request, res: Response) {
    const rawBody =
      req.rawBody ?? Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}), 'utf8')
    const parsedBody = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {}

    const outcome = await GitHubWebhookService.handlePush({
      projectId: String(req.params.projectId ?? ''),
      signatureHeader: req.header('x-hub-signature-256'),
      eventHeader: req.header('x-github-event'),
      deliveryHeader: req.header('x-github-delivery'),
      rawBody,
      parsedBody
    })

    return res.ok(outcome, { message: outcome.accepted ? 'Webhook deployment queued' : 'Webhook processed' })
  }
}

export default GitHubWebhookController
