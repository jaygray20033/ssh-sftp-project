import crypto from 'node:crypto'

import env from '@common/config/env'
import { BadRequestError, NotFoundError } from '@common/errors'
import { CryptoService } from '@common/services'

import HostRepository from '@modules/hosts/host.repository'
import ProjectRepository from '@modules/projects/project.repository'
import GitHubWebhookService, { signGitHubPayload } from '@modules/webhooks/github-webhook.service'

import { collectRemoteStackManifests } from './remote-manifest-scanner'
import { detectStack, type DetectedStack } from './stack-detector'
import { renderGeneratorPreview, type GeneratorPreviewResult } from './template.engine'

import type { DetectStackBody, PreviewGeneratorBody } from './dto'

export interface DetectStackResponse {
  stack: DetectedStack
  source: 'manual' | 'project'
  inspectedPath?: string
  projectSummary?: {
    id: string
    name: string
    repoUrl: string
    branch: string
    deployPath: string
    hasWebhookSecret: boolean
  }
}

class GeneratorService {
  static async detect(userId: string, body: DetectStackBody): Promise<DetectStackResponse> {
    if (body.mode === 'manual') {
      const stack = detectStack({
        files: body.files,
        contents: body.contents
      })
      return { stack, source: 'manual' }
    }

    const project = await ProjectRepository.findByIdAndUserId(body.projectId, userId)
    if (!project) {
      throw new NotFoundError('Project not found')
    }

    const host = await HostRepository.findByIdAndUserId(project.hostId, userId)
    if (!host) {
      throw new NotFoundError('Target host not found')
    }

    const baseDeploy = project.deployPath.replace(/\/+$/, '')
    const candidateDirs = [`${baseDeploy}/current`, `${baseDeploy}/repo`, baseDeploy]

    let chosenDir: string | null = null
    let scannedFiles: string[] = []
    let contents: Record<string, string> = {}

    for (const candidate of candidateDirs) {
      try {
        const collected = await collectRemoteStackManifests(host, candidate)
        if (collected.files.length > 0) {
          chosenDir = candidate
          scannedFiles = collected.files
          contents = collected.contents
          break
        }
      } catch {
        // Candidate directory may not exist yet before the first deploy; try next fallback.
      }
    }

    const stack = detectStack({
      files: scannedFiles,
      contents
    })

    return {
      stack,
      source: 'project',
      inspectedPath: chosenDir ?? undefined,
      projectSummary: {
        id: project.id,
        name: project.name,
        repoUrl: project.repoUrl,
        branch: project.branch,
        deployPath: project.deployPath,
        hasWebhookSecret: Boolean(project.webhookSecret)
      }
    }
  }

  static async preview(
    userId: string,
    body: PreviewGeneratorBody,
    publicBaseUrl?: string
  ): Promise<GeneratorPreviewResult> {
    let appName = body.options.appName
    if (body.options.projectId) {
      const project = await ProjectRepository.findByIdAndUserId(body.options.projectId, userId)
      if (!project) {
        throw new NotFoundError('Project not found')
      }
      if (!appName) {
        appName = project.name
      }
    }

    const baseUrl = publicBaseUrl || env.CLIENT_URL

    return renderGeneratorPreview(body.stack, {
      ...body.options,
      appName,
      publicBaseUrl: baseUrl
    })
  }

  /**
   * Verifies end-to-end HMAC webhook signing for a project using a safe `ping` event (C05)
   * without triggering a production deployment.
   */
  static async pingProjectWebhook(
    userId: string,
    projectId: string
  ): Promise<{ ok: boolean; outcome: string; endpointPath: string }> {
    const project = await ProjectRepository.findByIdAndUserId(projectId, userId)
    if (!project) {
      throw new NotFoundError('Project not found')
    }
    if (!project.webhookSecret) {
      throw new BadRequestError('Project does not have a Webhook Secret configured yet')
    }

    let plainSecret: string
    try {
      plainSecret = CryptoService.decrypt(project.webhookSecret)
    } catch {
      throw new BadRequestError('Stored Webhook Secret could not be decrypted; please save a new secret')
    }

    const payloadObj = { zen: 'ShellDeck CI/CD generator webhook verification', projectId: project.id }
    const rawBody = Buffer.from(JSON.stringify(payloadObj), 'utf8')
    const signature = signGitHubPayload(plainSecret, rawBody)
    const deliveryId = crypto.randomUUID()

    const result = await GitHubWebhookService.handlePush({
      projectId: project.id,
      signatureHeader: signature,
      eventHeader: 'ping',
      deliveryHeader: deliveryId,
      rawBody,
      parsedBody: payloadObj
    })

    return {
      ok: !result.accepted && result.reason === 'pong',
      outcome: result.accepted ? 'deployed' : result.reason,
      endpointPath: `/api/v1/webhooks/github/${project.id}`
    }
  }
}

export default GeneratorService
