import env from '@common/config/env'

import GeneratorAiService from './generator-ai.service'
import GeneratorService from './generator.service'
import GitHubPrService from './github-pr.service'

import type {
  AiManifestSuggestionBody,
  CheckGitHubConflictsBody,
  CreateGitHubPrBody,
  DetectStackBody,
  GitHubCallbackBodySchema,
  PreviewGeneratorBody,
  UpdateAiSettingsBody
} from './dto'
import type { Request, Response } from 'express'

class GeneratorController {
  static async detect(req: Request, res: Response): Promise<void> {
    const result = await GeneratorService.detect(req.user!.id, req.body as DetectStackBody)
    res.ok(result, { message: 'Stack detected successfully' })
  }

  static async preview(req: Request, res: Response): Promise<void> {
    const proto = req.protocol
    const hostHeader = req.get('host')
    const inferredBaseUrl = hostHeader ? `${proto}://${hostHeader}` : env.CLIENT_URL
    const result = await GeneratorService.preview(req.user!.id, req.body as PreviewGeneratorBody, inferredBaseUrl)
    res.ok(result, { message: 'CI/CD files generated successfully' })
  }

  static async pingWebhook(req: Request, res: Response): Promise<void> {
    const { projectId } = req.body as { projectId: string }
    const result = await GeneratorService.pingProjectWebhook(req.user!.id, projectId)
    res.ok(result, { message: 'Webhook HMAC verification succeeded' })
  }

  static async getGitHubStatus(req: Request, res: Response): Promise<void> {
    const status = await GitHubPrService.getStatus(req.user!.id)
    res.ok(status)
  }

  static async getGitHubAuthorizeUrl(req: Request, res: Response): Promise<void> {
    const privateRepos = Boolean((req.query as { privateRepos?: boolean }).privateRepos)
    const data = GitHubPrService.getAuthorizeUrl(req.user!.id, privateRepos)
    res.ok(data)
  }

  static async handleGitHubCallback(req: Request, res: Response): Promise<void> {
    const { code, state } = req.body as { code: string; state: string }
    const status = await GitHubPrService.handleOAuthCallback(req.user!.id, code, state)
    res.ok(status, { message: 'GitHub account connected' })
  }

  static async revokeGitHub(req: Request, res: Response): Promise<void> {
    await GitHubPrService.revoke(req.user!.id)
    res.ok({ revoked: true }, { message: 'GitHub token revoked and deleted' })
  }

  static async checkGitHubConflicts(req: Request, res: Response): Promise<void> {
    const result = await GitHubPrService.checkConflicts(req.user!.id, req.body as CheckGitHubConflictsBody)
    res.ok(result)
  }

  static async createGitHubPullRequest(req: Request, res: Response): Promise<void> {
    const result = await GitHubPrService.createPullRequest(req.user!.id, req.body as CreateGitHubPrBody)
    res.created(result, { message: 'Pull request created successfully' })
  }

  static async getAiSettings(req: Request, res: Response): Promise<void> {
    const settings = await GeneratorAiService.getSettings(req.user!.id)
    res.ok(settings)
  }

  static async updateAiSettings(req: Request, res: Response): Promise<void> {
    const settings = await GeneratorAiService.updateSettings(req.user!.id, req.body as UpdateAiSettingsBody)
    res.ok(settings, { message: 'AI settings updated' })
  }

  static async deleteAiKey(req: Request, res: Response): Promise<void> {
    const settings = await GeneratorAiService.deleteApiKey(req.user!.id)
    res.ok(settings, { message: 'AI API key deleted' })
  }

  static async prepareAiPayload(req: Request, res: Response): Promise<void> {
    const data = GeneratorAiService.preparePayload(req.body as AiManifestSuggestionBody)
    res.ok(data)
  }

  static async suggestWithAi(req: Request, res: Response): Promise<void> {
    const result = await GeneratorAiService.suggest(req.user!.id, req.body as AiManifestSuggestionBody)
    res.ok(result, { message: 'AI suggestions generated and validated' })
  }
}

// Keep unused type import clean if referenced only for documentation.
export type _GitHubCallbackBody = typeof GitHubCallbackBodySchema

export default GeneratorController
