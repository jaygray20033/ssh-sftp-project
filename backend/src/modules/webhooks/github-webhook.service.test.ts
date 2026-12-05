import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DeploymentStatus, DeploymentTrigger, ProjectPreset } from '@common/constants/deploy.constant'
import { UnauthorizedError } from '@common/errors'
import { CryptoService } from '@common/services'

import DeployRunner from '@modules/deployments/deploy.runner'
import HostRepository from '@modules/hosts/host.repository'
import ProjectRepository from '@modules/projects/project.repository'

import type { Deployment } from '@entities/deployment.entity'
import type { Host } from '@entities/host.entity'
import type { Project } from '@entities/project.entity'

import GitHubWebhookService, { signGitHubPayload } from './github-webhook.service'

vi.mock('@modules/projects/project.repository', () => ({ default: { findById: vi.fn() } }))
vi.mock('@modules/hosts/host.repository', () => ({ default: { findByIdAndUserId: vi.fn() } }))
vi.mock('@modules/deployments/deploy.runner', () => ({ default: { startDeployment: vi.fn() } }))

const PROJECT_UUID = 'a1b2c3d4-e5f6-4890-abcd-ef1234567890'
const SECRET = 'my-github-webhook-secret-999'

const makeProject = (): Project =>
  ({
    id: PROJECT_UUID,
    userId: 'user-1',
    hostId: 'host-1',
    name: 'jobviet',
    branch: 'main',
    preset: ProjectPreset.NODE_PM2,
    webhookSecret: CryptoService.encrypt(SECRET)
  }) as Project

const makeHost = (): Host =>
  ({
    id: 'host-1',
    userId: 'user-1',
    hostKeyFingerprint: 'SHA256:trusted'
  }) as Host

describe('GitHubWebhookService (D09)', () => {
  beforeEach(() => {
    GitHubWebhookService.clearDeliveryCacheForTests()
    vi.clearAllMocks()
    vi.mocked(ProjectRepository.findById).mockResolvedValue(makeProject())
    vi.mocked(HostRepository.findByIdAndUserId).mockResolvedValue(makeHost())
    vi.mocked(DeployRunner.startDeployment).mockResolvedValue({
      deployment: { id: 'dep-webhook-1', status: DeploymentStatus.RUNNING } as Deployment,
      completion: Promise.resolve({ id: 'dep-webhook-1', status: DeploymentStatus.SUCCESS } as Deployment)
    })
  })

  it('returns neutral 401 when signature is missing, invalid, or project does not exist', async () => {
    const bodyObj = { ref: 'refs/heads/main' }
    const rawBody = Buffer.from(JSON.stringify(bodyObj), 'utf8')

    // Missing signature -> 401
    await expect(
      GitHubWebhookService.handlePush({
        projectId: PROJECT_UUID,
        eventHeader: 'push',
        deliveryHeader: 'del-1',
        rawBody,
        parsedBody: bodyObj
      })
    ).rejects.toBeInstanceOf(UnauthorizedError)

    // Wrong signature -> 401
    await expect(
      GitHubWebhookService.handlePush({
        projectId: PROJECT_UUID,
        signatureHeader: signGitHubPayload('wrong-secret', rawBody),
        eventHeader: 'push',
        deliveryHeader: 'del-2',
        rawBody,
        parsedBody: bodyObj
      })
    ).rejects.toBeInstanceOf(UnauthorizedError)

    // Non-existent project -> identical neutral 401 (does not leak 404)
    vi.mocked(ProjectRepository.findById).mockResolvedValueOnce(null)
    await expect(
      GitHubWebhookService.handlePush({
        projectId: PROJECT_UUID,
        signatureHeader: signGitHubPayload(SECRET, rawBody),
        eventHeader: 'push',
        deliveryHeader: 'del-3',
        rawBody,
        parsedBody: bodyObj
      })
    ).rejects.toBeInstanceOf(UnauthorizedError)
  })

  it('ignores non-matching branches and replayed X-GitHub-Delivery IDs, and triggers webhook deploy on matching push', async () => {
    const wrongBranch = { ref: 'refs/heads/develop' }
    const wrongRaw = Buffer.from(JSON.stringify(wrongBranch), 'utf8')

    const branchRes = await GitHubWebhookService.handlePush({
      projectId: PROJECT_UUID,
      signatureHeader: signGitHubPayload(SECRET, wrongRaw),
      eventHeader: 'push',
      deliveryHeader: 'del-branch',
      rawBody: wrongRaw,
      parsedBody: wrongBranch
    })
    expect(branchRes).toEqual({ accepted: false, reason: 'branch_mismatch' })
    expect(DeployRunner.startDeployment).not.toHaveBeenCalled()

    const mainPush = { ref: 'refs/heads/main', after: '1234567' }
    const mainRaw = Buffer.from(JSON.stringify(mainPush), 'utf8')
    const sig = signGitHubPayload(SECRET, mainRaw)

    const okRes = await GitHubWebhookService.handlePush({
      projectId: PROJECT_UUID,
      signatureHeader: sig,
      eventHeader: 'push',
      deliveryHeader: 'del-main-1',
      rawBody: mainRaw,
      parsedBody: mainPush
    })
    expect(okRes).toEqual({ accepted: true, deploymentId: 'dep-webhook-1' })
    expect(DeployRunner.startDeployment).toHaveBeenCalledWith(
      expect.objectContaining({ id: PROJECT_UUID }),
      expect.objectContaining({ id: 'host-1' }),
      DeploymentTrigger.WEBHOOK
    )

    // Replaying the exact same X-GitHub-Delivery ID is ignored
    const replayRes = await GitHubWebhookService.handlePush({
      projectId: PROJECT_UUID,
      signatureHeader: sig,
      eventHeader: 'push',
      deliveryHeader: 'del-main-1',
      rawBody: mainRaw,
      parsedBody: mainPush
    })
    expect(replayRes).toEqual({ accepted: false, reason: 'duplicate_delivery' })
    expect(DeployRunner.startDeployment).toHaveBeenCalledTimes(1)
  })
})
