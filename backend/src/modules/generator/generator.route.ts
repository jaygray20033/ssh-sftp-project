import { Router } from 'express'

import { validateBody, validateQuery } from '@common/middlewares'

import {
  AiManifestSuggestionBodySchema,
  CheckGitHubConflictsBodySchema,
  CreateGitHubPrBodySchema,
  DetectStackBodySchema,
  GitHubAuthorizeQuerySchema,
  GitHubCallbackBodySchema,
  PreviewGeneratorBodySchema,
  UpdateAiSettingsBodySchema,
  WebhookPingBodySchema
} from './dto'
import GeneratorController from './generator.controller'

const router = Router()

// Stack detection & offline template preview (C01, C02, C03, C05)
router.post('/detect', validateBody(DetectStackBodySchema), GeneratorController.detect)
router.post('/preview', validateBody(PreviewGeneratorBodySchema), GeneratorController.preview)
router.post('/webhook-ping', validateBody(WebhookPingBodySchema), GeneratorController.pingWebhook)

// GitHub OAuth & PR creation on shelldeck/ci-setup (C06)
router.get('/github/status', GeneratorController.getGitHubStatus)
router.get('/github/authorize', validateQuery(GitHubAuthorizeQuerySchema), GeneratorController.getGitHubAuthorizeUrl)
router.post('/github/callback', validateBody(GitHubCallbackBodySchema), GeneratorController.handleGitHubCallback)
router.delete('/github', GeneratorController.revokeGitHub)
router.post(
  '/github/check-conflicts',
  validateBody(CheckGitHubConflictsBodySchema),
  GeneratorController.checkGitHubConflicts
)
router.post('/github/create-pr', validateBody(CreateGitHubPrBodySchema), GeneratorController.createGitHubPullRequest)

// Optional BYOK AI assistant, disabled by default (C07)
router.get('/ai/settings', GeneratorController.getAiSettings)
router.put('/ai/settings', validateBody(UpdateAiSettingsBodySchema), GeneratorController.updateAiSettings)
router.delete('/ai/key', GeneratorController.deleteAiKey)
router.post('/ai/prepare', validateBody(AiManifestSuggestionBodySchema), GeneratorController.prepareAiPayload)
router.post('/ai/suggest', validateBody(AiManifestSuggestionBodySchema), GeneratorController.suggestWithAi)

export default router
