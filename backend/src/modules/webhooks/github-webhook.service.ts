import crypto from 'node:crypto'

import NodeCache from 'node-cache'

import { DeploymentTrigger } from '@common/constants/deploy.constant'
import { ConflictError, UnauthorizedError } from '@common/errors'
import { CryptoService } from '@common/services'

import DeployRunner from '@modules/deployments/deploy.runner'
import HostRepository from '@modules/hosts/host.repository'
import ProjectRepository from '@modules/projects/project.repository'

const seenDeliveries = new NodeCache({ stdTTL: 86_400, checkperiod: 300, useClones: false })

const DUMMY_SECRET = 'shelldeck-dummy-webhook-secret-for-constant-time'
const UUID_V4_LIKE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const signGitHubPayload = (secret: string, rawBody: Buffer): string =>
  `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`

export const verifyGitHubSignature = (
  secret: string,
  rawBody: Buffer,
  signatureHeader: string | undefined
): boolean => {
  const expected = Buffer.from(signGitHubPayload(secret, rawBody), 'utf8')
  const provided = Buffer.from((signatureHeader ?? '').trim(), 'utf8')
  if (expected.length !== provided.length) {
    // Still perform a dummy comparison of equal length to keep timing flat.
    crypto.timingSafeEqual(expected, expected)
    return false
  }
  return crypto.timingSafeEqual(expected, provided)
}

export interface GitHubWebhookInput {
  projectId: string
  signatureHeader?: string
  eventHeader?: string
  deliveryHeader?: string
  rawBody: Buffer
  parsedBody: Record<string, unknown>
}

export type GitHubWebhookOutcome =
  | { accepted: true; deploymentId: string }
  | {
      accepted: false
      reason: 'pong' | 'ignored_event' | 'duplicate_delivery' | 'branch_mismatch' | 'branch_deleted' | 'already_running'
    }

class GitHubWebhookService {
  static clearDeliveryCacheForTests(): void {
    seenDeliveries.flushAll()
  }

  /**
   * Handles `POST /webhooks/github/:projectId` (D09):
   * - Always returns a neutral 401 on missing/invalid signature OR unknown/unconfigured project
   *   so attackers cannot probe whether `projectId` exists.
   * - Blocks replay via `X-GitHub-Delivery`.
   * - Triggers deployment with `triggeredBy = 'webhook'` only on pushes to the configured branch.
   */
  static async handlePush(input: GitHubWebhookInput): Promise<GitHubWebhookOutcome> {
    const { projectId, signatureHeader, eventHeader, deliveryHeader, rawBody, parsedBody } = input

    const project = UUID_V4_LIKE.test(projectId) ? await ProjectRepository.findById(projectId) : null

    let plainSecret: string | null = null
    if (project?.webhookSecret) {
      try {
        plainSecret = CryptoService.decrypt(project.webhookSecret)
      } catch {
        plainSecret = null
      }
    }

    if (!project || !plainSecret) {
      verifyGitHubSignature(DUMMY_SECRET, rawBody, signatureHeader)
      throw new UnauthorizedError('Invalid webhook signature')
    }

    if (!verifyGitHubSignature(plainSecret, rawBody, signatureHeader)) {
      throw new UnauthorizedError('Invalid webhook signature')
    }

    const deliveryId = deliveryHeader?.trim()
    if (!deliveryId) {
      throw new UnauthorizedError('Invalid webhook signature')
    }

    const cacheKey = `${project.id}:${deliveryId}`
    if (seenDeliveries.has(cacheKey)) {
      return { accepted: false, reason: 'duplicate_delivery' }
    }
    seenDeliveries.set(cacheKey, true)

    const eventName = (eventHeader ?? '').trim().toLowerCase()
    if (eventName === 'ping') {
      return { accepted: false, reason: 'pong' }
    }
    if (eventName !== 'push') {
      return { accepted: false, reason: 'ignored_event' }
    }

    if (parsedBody.deleted === true) {
      return { accepted: false, reason: 'branch_deleted' }
    }

    const expectedRef = `refs/heads/${project.branch}`
    if (parsedBody.ref !== expectedRef) {
      return { accepted: false, reason: 'branch_mismatch' }
    }

    const host = await HostRepository.findByIdAndUserId(project.hostId, project.userId)
    if (!host || !host.hostKeyFingerprint) {
      throw new UnauthorizedError('Invalid webhook signature')
    }

    try {
      const { deployment, completion } = await DeployRunner.startDeployment(project, host, DeploymentTrigger.WEBHOOK)
      void completion.catch(() => {})
      return { accepted: true, deploymentId: deployment.id }
    } catch (err) {
      if (err instanceof ConflictError) {
        return { accepted: false, reason: 'already_running' }
      }
      throw err
    }
  }
}

export default GitHubWebhookService
