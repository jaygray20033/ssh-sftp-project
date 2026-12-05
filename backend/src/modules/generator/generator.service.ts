import crypto from 'node:crypto'

import env from '@common/config/env'
import { BadRequestError, NotFoundError } from '@common/errors'
import { CryptoService } from '@common/services'

import HostRepository from '@modules/hosts/host.repository'
import ProjectRepository from '@modules/projects/project.repository'
import SftpService from '@modules/sftp/sftp.service'
import GitHubWebhookService, { signGitHubPayload } from '@modules/webhooks/github-webhook.service'

import { detectStack, type DetectedStack } from './stack-detector'
import { renderGeneratorPreview, type GeneratorPreviewResult } from './template.engine'

import type { DetectStackBody, PreviewGeneratorBody } from './dto'
import type { Readable } from 'node:stream'

// Safe, non-secret manifest filenames eligible to be read via SFTP during stack detection (C03).
const SFTP_READABLE_MANIFESTS = new Set([
  'package.json',
  'composer.json',
  'requirements.txt',
  'pyproject.toml',
  '.nvmrc',
  '.node-version',
  '.python-version',
  'runtime.txt',
  'dockerfile',
  'docker-compose.yml',
  'docker-compose.yaml',
  'compose.yml',
  'compose.yaml'
])

const MAX_MANIFEST_BYTES = 64 * 1024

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

const readStreamBounded = (stream: Readable, maxBytes: number): Promise<string> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let total = 0

    stream.on('data', (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      if (total + buf.length > maxBytes) {
        const remaining = maxBytes - total
        if (remaining > 0) chunks.push(buf.subarray(0, remaining))
        total = maxBytes
        stream.destroy()
        resolve(Buffer.concat(chunks).toString('utf8'))
        return
      }
      chunks.push(buf)
      total += buf.length
    })
    stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    stream.on('error', (err) => reject(err))
  })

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
    let entryNames: string[] = []

    for (const candidate of candidateDirs) {
      try {
        const listed = await SftpService.list(host, candidate)
        const nonDotEntries = listed.entries.filter((e) => e.name !== '.' && e.name !== '..')
        if (nonDotEntries.length > 0) {
          chosenDir = candidate
          entryNames = nonDotEntries.map((e) => e.name)
          break
        }
      } catch {
        // Candidate directory may not exist yet before the first deploy; try next fallback.
      }
    }

    const contents: Record<string, string> = {}
    if (chosenDir) {
      for (const fileName of entryNames) {
        if (!SFTP_READABLE_MANIFESTS.has(fileName.toLowerCase())) continue
        try {
          const { stream, size } = await SftpService.openReadStream(host, `${chosenDir}/${fileName}`)
          if (size > MAX_MANIFEST_BYTES * 4) {
            stream.destroy()
            continue
          }
          contents[fileName] = await readStreamBounded(stream, MAX_MANIFEST_BYTES)
        } catch {
          // Ignore unreadable individual manifest files and continue detection.
        }
      }
    }

    const stack = detectStack({
      files: entryNames,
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
