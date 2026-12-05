import { Router } from 'express'

import { webhookRateLimiterMiddleware } from '@common/middlewares'

import GitHubWebhookController from './github-webhook.controller'

const router = Router()

router.post('/github/:projectId', webhookRateLimiterMiddleware, GitHubWebhookController.receive)

export default router
