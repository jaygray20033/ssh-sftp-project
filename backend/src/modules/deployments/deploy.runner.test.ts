import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  DeploymentStatus,
  DeploymentStepStatus,
  DeploymentTrigger,
  ProjectPreset
} from '@common/constants/deploy.constant'
import { ConflictError } from '@common/errors'
import { CryptoService } from '@common/services'

import type { DeploymentStep } from '@entities/deployment-step.entity'
import type { Deployment } from '@entities/deployment.entity'
import type { Host } from '@entities/host.entity'
import type { Project } from '@entities/project.entity'

import DeployLogHub, { TRUNCATED_LOG_BANNER, truncateLogExcerpt } from './deploy-log.hub'
import DeployRecoveryService from './deploy.recovery'
import DeployRunner, { buildPruneReleasesCommand } from './deploy.runner'
import DeploymentRepository from './deployment.repository'

import type { Client } from 'ssh2'

const deployments = new Map<string, Deployment>()
const stepsByDeployment = new Map<string, DeploymentStep[]>()
let currentReleaseByProject = new Map<string, string | null>()
let seq = 0

vi.mock('@modules/hosts/ssh.service', () => ({
  default: { connect: vi.fn() }
}))

vi.mock('@modules/projects/project.repository', () => ({
  default: {
    updateCurrentRelease: vi.fn(async (id: string, rel: string | null) => {
      currentReleaseByProject.set(id, rel)
    })
  }
}))

vi.mock('./deployment.repository', () => ({
  default: {
    create: vi.fn(async (data: Partial<Deployment>) => {
      const id = `dep-${++seq}`
      const created = { id, createdAt: new Date(), updatedAt: new Date(), deletedAt: null, ...data } as Deployment
      deployments.set(id, created)
      return created
    }),
    update: vi.fn(async (id: string, data: Partial<Deployment>) => {
      const cur = deployments.get(id)
      if (cur) deployments.set(id, { ...cur, ...data } as Deployment)
    }),
    findByIdAndUserId: vi.fn(async (id: string, userId: string) => {
      const d = deployments.get(id)
      return d && d.userId === userId ? d : null
    }),
    findIncomplete: vi.fn(async () =>
      [...deployments.values()].filter(
        (d) => d.status === DeploymentStatus.RUNNING || d.status === DeploymentStatus.QUEUED
      )
    )
  }
}))

vi.mock('./deployment-step.repository', () => ({
  default: {
    createMany: vi.fn(async (items: Array<Partial<DeploymentStep>>) => {
      const created = items.map((s) => ({
        id: `step-${++seq}`,
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
        ...s
      })) as DeploymentStep[]
      if (created[0]) stepsByDeployment.set(created[0].deploymentId, created)
      return created
    }),
    update: vi.fn(async (id: string, data: Partial<DeploymentStep>) => {
      for (const list of stepsByDeployment.values()) {
        const found = list.find((s) => s.id === id)
        if (found) Object.assign(found, data)
      }
    }),
    findByDeploymentId: vi.fn(async (deploymentId: string) => stepsByDeployment.get(deploymentId) ?? []),
    failIncompleteForDeployment: vi.fn(async (deploymentId: string) => {
      for (const s of stepsByDeployment.get(deploymentId) ?? []) {
        if (s.status === DeploymentStepStatus.PENDING || s.status === DeploymentStepStatus.RUNNING) {
          s.status = DeploymentStepStatus.FAILED
        }
      }
    }),
    cancelPendingForDeployment: vi.fn(async (deploymentId: string) => {
      for (const s of stepsByDeployment.get(deploymentId) ?? []) {
        if (s.status === DeploymentStepStatus.PENDING) s.status = DeploymentStepStatus.CANCELLED
      }
    })
  }
}))

const mockClient = () => ({ end: vi.fn() }) as unknown as Client

const makeHost = (): Host =>
  ({
    id: 'host-1',
    userId: 'user-1',
    name: 'vps-1',
    hostname: '203.0.113.5',
    port: 22,
    hostKeyFingerprint: 'SHA256:trusted'
  }) as Host

const makeProject = (overrides: Partial<Project> = {}): Project =>
  ({
    id: 'proj-1',
    userId: 'user-1',
    hostId: 'host-1',
    name: 'demo-web',
    repoUrl: 'git@github.com:org/demo-web.git',
    branch: 'main',
    deployPath: '/var/www/demo-web',
    preset: ProjectPreset.NODE_PM2,
    installCommand: 'pnpm install',
    buildCommand: 'pnpm build',
    startCommand: 'pm2 restart demo',
    healthCheckUrl: 'https://demo.example.com/health',
    healthCheckRetries: 2,
    autoRollback: true,
    keepReleases: 3,
    webhookSecret: null,
    encryptedEnv: CryptoService.encrypt(JSON.stringify({ DB_PASS: 'TOP_SECRET_PASS_999', NODE_ENV: 'production' })),
    deployKeyPublic: null,
    currentRelease: '20261201000000',
    ...overrides
  }) as Project

describe('DeployRunner, Rollback, Auto-Rollback, Cancel & Log Hub (D03, D04, D06, D07)', () => {
  beforeEach(() => {
    deployments.clear()
    stepsByDeployment.clear()
    currentReleaseByProject = new Map()
    seq = 0
    DeployRunner.resetForTests()
    DeployLogHub.resetForTests()
    vi.clearAllMocks()
  })

  it('runs steps sequentially, injects env via stdin (never in command), masks secrets in logs, and prunes old releases', async () => {
    const executedCommands: string[] = []
    let capturedStdin = ''

    const project = makeProject()
    const { deployment, completion } = await DeployRunner.startDeployment(
      project,
      makeHost(),
      DeploymentTrigger.MANUAL,
      {
        connectSsh: async () => mockClient(),
        writeStdinCommand: async (_client, cmd, stdinPayload) => {
          executedCommands.push(cmd)
          capturedStdin = stdinPayload
          return { stdout: '', stderr: '', exitCode: 0, interrupted: false }
        },
        execCommand: async (_client, cmd, opts) => {
          executedCommands.push(cmd)
          if (cmd.includes('__COMMIT_SHA__')) {
            opts?.onStdout?.('Cloning...\nLeaked? TOP_SECRET_PASS_999\n__COMMIT_SHA__:abcdef123456\n')
            return { stdout: '__COMMIT_SHA__:abcdef123456\n', stderr: '', exitCode: 0, interrupted: false }
          }
          if (cmd.includes('__PREV_RELEASE__')) {
            return {
              stdout: '__PREV_RELEASE__:/var/www/demo-web/releases/20261201000000\n',
              stderr: '',
              exitCode: 0,
              interrupted: false
            }
          }
          opts?.onStdout?.('ok\n')
          return { stdout: 'ok\n', stderr: '', exitCode: 0, interrupted: false }
        },
        httpRequest: async () => ({ statusCode: 200, responseMs: 35, sslExpiresAt: null, body: 'ok' }),
        sleep: async () => {}
      }
    )

    const finished = await completion
    expect(finished.status).toBe(DeploymentStatus.SUCCESS)
    expect(deployments.get(deployment.id)?.commitSha).toBe('abcdef123456')

    // Env secret MUST be written via stdin and NEVER appear in any shell command string or logExcerpt
    expect(capturedStdin).toContain("DB_PASS='TOP_SECRET_PASS_999'")
    expect(executedCommands.join('\n')).not.toContain('TOP_SECRET_PASS_999')
    expect(finished.logExcerpt).toContain('Leaked? ***')
    expect(finished.logExcerpt).not.toContain('TOP_SECRET_PASS_999')

    // All 7 steps succeeded in order
    const steps = stepsByDeployment.get(deployment.id)!
    expect(steps.map((s) => `${s.order}:${s.name}:${s.status}`)).toEqual([
      '1:clone:success',
      '2:shared:success',
      '3:install:success',
      '4:build:success',
      '5:release:success',
      '6:restart:success',
      '7:health_check:success'
    ])

    // Release pruning command keeps keepReleases (3 -> tail -n +4)
    expect(buildPruneReleasesCommand('/var/www/demo-web/releases', 3)).toContain('tail -n +4')
  })

  it('stops pipeline immediately on mid-step failure and blocks overlapping deploys with 409 Conflict', async () => {
    let releaseGate!: () => void
    const gatePromise = new Promise<void>((r) => (releaseGate = r))

    const project = makeProject()
    const first = await DeployRunner.startDeployment(project, makeHost(), DeploymentTrigger.MANUAL, {
      connectSsh: async () => mockClient(),
      writeStdinCommand: async () => ({ stdout: '', stderr: '', exitCode: 0, interrupted: false }),
      execCommand: async (_c, cmd) => {
        if (cmd.includes('pnpm build')) {
          await gatePromise
          return { stdout: '', stderr: 'SyntaxError in build', exitCode: 1, interrupted: false }
        }
        return { stdout: '__COMMIT_SHA__:1111111\n', stderr: '', exitCode: 0, interrupted: false }
      }
    })

    // Overlapping deploy for same project is rejected with 409
    await expect(DeployRunner.startDeployment(project, makeHost(), DeploymentTrigger.MANUAL)).rejects.toBeInstanceOf(
      ConflictError
    )

    releaseGate()
    const finished = await first.completion
    expect(finished.status).toBe(DeploymentStatus.FAILED)

    const steps = stepsByDeployment.get(first.deployment.id)!
    expect(steps.find((s) => s.name === 'build')?.status).toBe(DeploymentStepStatus.FAILED)
    expect(steps.find((s) => s.name === 'release')?.status).toBe(DeploymentStepStatus.PENDING)
    expect(steps.find((s) => s.name === 'restart')?.status).toBe(DeploymentStepStatus.PENDING)
  })

  it('automatically rolls back to previous release when post-deploy health check fails (D07)', async () => {
    const executed: string[] = []
    const project = makeProject({ autoRollback: true, currentRelease: '20261201000000' })

    const { completion } = await DeployRunner.startDeployment(project, makeHost(), DeploymentTrigger.MANUAL, {
      connectSsh: async () => mockClient(),
      writeStdinCommand: async () => ({ stdout: '', stderr: '', exitCode: 0, interrupted: false }),
      execCommand: async (_c, cmd) => {
        executed.push(cmd)
        if (cmd.includes('__PREV_RELEASE__')) {
          return {
            stdout: '__PREV_RELEASE__:/var/www/demo-web/releases/20261201000000\n',
            stderr: '',
            exitCode: 0,
            interrupted: false
          }
        }
        return { stdout: 'ok\n', stderr: '', exitCode: 0, interrupted: false }
      },
      httpRequest: async () => ({ statusCode: 502, responseMs: 20, sslExpiresAt: null, body: 'bad gateway' }),
      sleep: async () => {}
    })

    const finished = await completion
    expect(finished.status).toBe(DeploymentStatus.ROLLED_BACK)
    expect(currentReleaseByProject.get(project.id)).toBe('20261201000000')
    expect(executed.some((cmd) => cmd.includes('/var/www/demo-web/releases/20261201000000'))).toBe(true)
  })

  it('supports manual rollback to previous release (D06), cancel mid-run (D03), and startup orphan recovery', async () => {
    const project = makeProject({ healthCheckUrl: null })

    // Manual rollback picks the release right before current (20261203 -> 20261202)
    const rb = await DeployRunner.startRollback(project, makeHost(), undefined, {
      connectSsh: async () => mockClient(),
      execCommand: async (_c, cmd) => {
        if (cmd.includes('__CUR__:')) {
          return {
            stdout: [
              '__CUR__:/var/www/demo-web/releases/20261203000000',
              '/var/www/demo-web/releases/20261203000000',
              '/var/www/demo-web/releases/20261202000000',
              '/var/www/demo-web/releases/20261201000000'
            ].join('\n'),
            stderr: '',
            exitCode: 0,
            interrupted: false
          }
        }
        return { stdout: '', stderr: '', exitCode: 0, interrupted: false }
      }
    })
    const rbFinished = await rb.completion
    expect(rbFinished.status).toBe(DeploymentStatus.ROLLED_BACK)
    expect(deployments.get(rb.deployment.id)?.releaseName).toBe('20261202000000')
    expect(currentReleaseByProject.get(project.id)).toBe('20261202000000')

    // Cancel running deployment
    let notifyInFlight!: () => void
    const inFlight = new Promise<void>((r) => (notifyInFlight = r))
    const running = await DeployRunner.startDeployment(project, makeHost(), DeploymentTrigger.MANUAL, {
      connectSsh: async () => mockClient(),
      writeStdinCommand: async () => ({ stdout: '', stderr: '', exitCode: 0, interrupted: false }),
      execCommand: (_c, _cmd, opts) =>
        new Promise((resolve) => {
          notifyInFlight()
          if (opts?.signal?.aborted) {
            resolve({ stdout: '', stderr: '', exitCode: null, interrupted: true })
            return
          }
          opts?.signal?.addEventListener('abort', () => {
            resolve({ stdout: '', stderr: '', exitCode: null, interrupted: true })
          })
        })
    })
    await inFlight
    expect(DeployRunner.cancelDeployment(running.deployment.id)).toBe(true)
    const cancelled = await running.completion
    expect(cancelled.status).toBe(DeploymentStatus.CANCELLED)

    // Orphan recovery on server restart
    await DeploymentRepository.create({
      projectId: project.id,
      userId: project.userId,
      status: DeploymentStatus.RUNNING,
      triggeredBy: DeploymentTrigger.MANUAL,
      startedAt: new Date()
    })
    const recoveredCount = await DeployRecoveryService.recoverIncompleteDeployments()
    expect(recoveredCount).toBe(1)
  })

  it('truncates logExcerpt above 200 KB keeping the tail and prepending truncation banner (D04)', () => {
    const bigLog = Array.from({ length: 5000 }, (_, i) => `line-${i}-${'x'.repeat(60)}`).join('\n')
    const truncated = truncateLogExcerpt(bigLog)
    expect(Buffer.byteLength(truncated, 'utf8')).toBeLessThanOrEqual(200 * 1024)
    expect(truncated.startsWith(TRUNCATED_LOG_BANNER)).toBe(true)
    expect(truncated).toContain('line-4999-')
    expect(truncated).not.toContain('line-0-')
  })
})
