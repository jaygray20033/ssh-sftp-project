import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { DeploymentStatus, ProjectPreset } from '@common/constants/deploy.constant'
import { BadRequestError, ConflictError } from '@common/errors'

const mockRuns = new Map<string, Record<string, unknown>>()
const mockAlertRulesCreated: Array<Record<string, unknown>> = []
const mockNotificationsSent: Array<Record<string, unknown>> = []

vi.mock('@modules/workflows/workflow.repository', () => ({
  default: {
    update: vi.fn(async () => {})
  }
}))

vi.mock('@modules/workflows/workflow-run.repository', () => ({
  default: {
    create: vi.fn(async (data: Record<string, unknown>) => {
      const row = { id: `run-${mockRuns.size + 1}`, ...data }
      mockRuns.set(String(row.id), row)
      return row
    }),
    update: vi.fn(async (id: string, patch: Record<string, unknown>) => {
      const existing = mockRuns.get(id)
      if (existing) Object.assign(existing, patch)
    }),
    findByIdAndUserId: vi.fn(async (id: string) => mockRuns.get(id) ?? null)
  }
}))

vi.mock('@modules/hosts/host.repository', () => ({
  default: {
    findByIdAndUserId: vi.fn(async () => ({
      id: 'host-1',
      userId: 'user-1',
      name: 'Prod VPS',
      hostname: '203.0.113.20',
      port: 22,
      hostKeyFingerprint: 'SHA256:trusted'
    }))
  }
}))

vi.mock('@modules/hosts/ssh.service', () => ({
  default: {
    connect: vi.fn(async () => ({
      removeAllListeners: vi.fn(),
      on: vi.fn(),
      end: vi.fn(),
      exec: (
        _cmd: string,
        cb: (err: null, stream: EventEmitter & { stderr: EventEmitter; close: () => void }) => void
      ) => {
        const stream = Object.assign(new EventEmitter(), {
          stderr: new EventEmitter(),
          close: () => stream.emit('close')
        })
        cb(null, stream)
        queueMicrotask(() => {
          stream.emit('exit', 0)
          stream.emit('close')
        })
      }
    }))
  }
}))

vi.mock('@modules/sftp/sftp.service', () => ({
  default: {
    upload: vi.fn(async (_host: unknown, localPath: string) => {
      await fs.promises.unlink(localPath).catch(() => {})
    }),
    list: vi.fn(async () => ({
      path: '/var/www/demo/repo',
      entries: [
        { name: 'package.json', type: 'file', size: 220, modifiedAt: '', permissions: '', owner: '' },
        { name: 'pnpm-lock.yaml', type: 'file', size: 8000, modifiedAt: '', permissions: '', owner: '' },
        { name: 'next.config.mjs', type: 'file', size: 80, modifiedAt: '', permissions: '', owner: '' }
      ]
    })),
    openReadStream: vi.fn(async () => {
      const pkgJson = JSON.stringify({
        name: 'demo-next',
        scripts: { build: 'next build', start: 'next start' },
        dependencies: { next: '15.1.0', react: '19.0.0' }
      })
      return {
        stream: Readable.from([Buffer.from(pkgJson, 'utf8')]),
        size: pkgJson.length,
        fileName: 'package.json'
      }
    })
  }
}))

vi.mock('@modules/projects/project.repository', () => ({
  default: {
    findByIdAndUserId: vi.fn(async () => null),
    findByUserIdAndName: vi.fn(async () => null),
    create: vi.fn(async (data: Record<string, unknown>) => ({ id: 'proj-auto-1', ...data })),
    update: vi.fn(async () => {})
  }
}))

vi.mock('@modules/projects/deploy-key.service', () => ({
  default: {
    generateOnHost: vi.fn(async () => 'ssh-ed25519 AAAAC3Nza... shelldeck')
  }
}))

const mockStartDeployment = vi.fn()
vi.mock('@modules/deployments/deploy.runner', () => ({
  default: {
    startDeployment: (...args: unknown[]) => mockStartDeployment(...args)
  }
}))

vi.mock('@modules/generator/github-pr.service', () => ({
  default: {
    getStatus: vi.fn(async () => ({
      configured: false,
      connected: false,
      username: null,
      scopes: null,
      connectedAt: null
    }))
  }
}))

vi.mock('@modules/nginx/nginx.service', () => ({
  default: {
    applyConfig: vi.fn(async () => ({ applied: true, rolledBack: false, testOutput: 'syntax is ok' })),
    issueCertificate: vi.fn(async () => ({ ok: true, exitCode: 0, dryRun: false, output: 'cert issued' }))
  }
}))

vi.mock('@modules/provision/provision.service', () => ({
  default: {
    run: vi.fn()
  }
}))

vi.mock('@modules/alerts/alert-rule.repository', () => ({
  default: {
    findAllByUserId: vi.fn(async () => [[], 0]),
    create: vi.fn(async (data: Record<string, unknown>) => {
      mockAlertRulesCreated.push(data)
      return { id: `rule-${mockAlertRulesCreated.length}`, ...data }
    })
  }
}))

vi.mock('@modules/http-monitors/http-monitor.repository', () => ({
  default: {
    findByIdAndUserId: vi.fn(async () => null),
    create: vi.fn(async (data: Record<string, unknown>) => ({ id: 'mon-1', ...data })),
    update: vi.fn(async () => {})
  }
}))

vi.mock('@modules/http-monitors/http-monitor.service', () => ({
  default: {
    checkNow: vi.fn(async () => ({}))
  }
}))

vi.mock('@modules/notifications/notification-channel.repository', () => ({
  default: {
    findEnabledByUserId: vi.fn(async () => [{ id: 'ch-tg', type: 'telegram', name: 'Ops Telegram' }])
  }
}))

vi.mock('@modules/notifications/notification.dispatcher', () => ({
  default: {
    sendToChannels: vi.fn(async (_channels: unknown, payload: Record<string, unknown>) => {
      mockNotificationsSent.push(payload)
    })
  }
}))

import { detectStack } from '@modules/generator/stack-detector'

import type { AutomationWorkflow } from '@entities/automation-workflow.entity'

import { CreateWorkflowBodySchema } from './dto/workflow.dto'
import WorkflowOrchestrator, {
  buildNginxSiteForWorkflow,
  mapStackToProjectDeployConfig,
  verifyZipFileHeader
} from './workflow.orchestrator'

const makeSampleWorkflow = (overrides: Partial<AutomationWorkflow> = {}): AutomationWorkflow =>
  ({
    id: 'wf-1',
    name: 'JobViet Auto Pipeline',
    userId: 'user-1',
    hostId: 'host-1',
    projectId: null,
    httpMonitorId: null,
    sourceType: 'git',
    repoUrl: 'https://github.com/acme/jobviet-next.git',
    branch: 'main',
    deployPath: '/var/www/jobviet',
    frontendDeployPath: null,
    domain: null,
    appPort: null,
    encryptedEnv: null,
    enableProvision: false,
    enableStackDetection: true,
    enableCicdGenerator: true,
    openGithubPr: false,
    enableDeploy: true,
    enableNginxProxy: false,
    enableSslCertbot: false,
    certbotEmail: null,
    enableMonitoring: true,
    notifyOnFinish: true,
    hasUploadedArchive: false,
    lastRunStatus: 'idle',
    lastRunAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    ...overrides
  }) as unknown as AutomationWorkflow

describe('Workflow Automation Orchestrator (End-to-End PaaS Flow)', () => {
  afterEach(() => {
    WorkflowOrchestrator.resetForTests()
    mockRuns.clear()
    mockAlertRulesCreated.length = 0
    mockNotificationsSent.length = 0
    vi.clearAllMocks()
  })

  it('maps detected stacks to optimal presets, builds Nginx configs, and validates ZIP headers + DTOs', async () => {
    const spaStack = detectStack({
      files: ['package.json', 'pnpm-lock.yaml', 'vite.config.ts'],
      contents: {
        'package.json': JSON.stringify({
          dependencies: { react: '^19.0.0' },
          devDependencies: { vite: '^6.0.0', typescript: '^5.8.0' },
          scripts: { build: 'vite build' }
        })
      }
    })
    const spaMapped = mapStackToProjectDeployConfig(spaStack, 'My SPA', null)
    expect(spaMapped.preset).toBe(ProjectPreset.STATIC_NGINX)
    expect(buildNginxSiteForWorkflow('spa.example.com', '/var/www/spa', spaStack, 80)).toContain(
      'try_files $uri $uri/ /index.html;'
    )

    const monoStack = detectStack({
      files: [
        'package.json',
        'pnpm-lock.yaml',
        'pnpm-workspace.yaml',
        'apps/api/package.json',
        'apps/web/package.json'
      ],
      contents: {
        'package.json': JSON.stringify({ packageManager: 'pnpm@10', scripts: { build: 'pnpm -r build' } }),
        'apps/api/package.json': JSON.stringify({
          scripts: { start: 'node dist/main.js' },
          dependencies: { '@nestjs/core': '^10.0.0' }
        }),
        'apps/web/package.json': JSON.stringify({
          dependencies: { react: '^18.0.0' },
          devDependencies: { vite: '^5.0.0' }
        })
      }
    })
    const monoMapped = mapStackToProjectDeployConfig(
      monoStack,
      'MuaHo-BanGium-123456',
      3100,
      '/var/www/muaho-bangium',
      false
    )
    expect(monoMapped.startCommand.length).toBeLessThan(980)

    // DTO requires repoUrl for git mode, allows omitting repoUrl for upload mode, blocks /etc deployPath
    expect(
      CreateWorkflowBodySchema.safeParse({
        name: 'Git missing URL',
        hostId: '11111111-2222-4333-8444-555555555555',
        sourceType: 'git',
        deployPath: '/var/www/app'
      }).success
    ).toBe(false)

    expect(
      CreateWorkflowBodySchema.safeParse({
        name: 'Upload mode OK',
        hostId: '11111111-2222-4333-8444-555555555555',
        sourceType: 'upload',
        deployPath: '/var/www/app'
      }).success
    ).toBe(true)

    expect(
      CreateWorkflowBodySchema.safeParse({
        name: 'Bad path',
        hostId: '11111111-2222-4333-8444-555555555555',
        sourceType: 'upload',
        deployPath: '/etc/nginx'
      }).success
    ).toBe(false)

    // Verify ZIP magic bytes check
    const tmpZip = path.join(os.tmpdir(), `sd-test-${Date.now()}.zip`)
    await fs.promises.writeFile(tmpZip, Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]))
    await expect(verifyZipFileHeader(tmpZip)).resolves.toBeUndefined()
    await fs.promises.unlink(tmpZip)

    const badZip = path.join(os.tmpdir(), `sd-bad-${Date.now()}.zip`)
    await fs.promises.writeFile(badZip, 'not-a-zip-file')
    await expect(verifyZipFileHeader(badZip)).rejects.toBeInstanceOf(BadRequestError)
    await fs.promises.unlink(badZip)
  })

  it('executes full A-to-Z pipeline: stack detect -> CI/CD -> deploy -> monitoring rules -> Telegram notification', async () => {
    mockStartDeployment.mockResolvedValue({
      deployment: { id: 'dep-1' },
      completion: Promise.resolve({
        id: 'dep-1',
        status: DeploymentStatus.SUCCESS,
        releaseName: '20261205090000',
        commitSha: 'abcdef1234567890'
      })
    })

    const wf = makeSampleWorkflow()
    const { completion } = await WorkflowOrchestrator.startRun({ id: 'user-1', email: 'ops@example.com' }, wf, {
      triggeredBy: 'manual'
    })

    const finishedRun = await completion
    expect(finishedRun.status).toBe('success')
    expect(finishedRun.deploymentId).toBe('dep-1')
    expect(finishedRun.detectedStack).toMatchObject({ framework: 'nextjs', packageManager: 'pnpm' })
    expect(finishedRun.generatedCicd).toBeTruthy()

    // Created 4 baseline host alert rules (CPU, RAM, Disk, Down)
    expect(mockAlertRulesCreated).toHaveLength(4)

    // Sent workflow.completed notification
    expect(mockNotificationsSent).toHaveLength(1)
    expect(mockNotificationsSent[0].event).toBe('workflow.completed')
  })

  it('blocks overlapping runs with 409 Conflict and sends failure alert when deploy fails', async () => {
    let resolveDeploy!: (val: unknown) => void
    mockStartDeployment.mockReturnValue({
      deployment: { id: 'dep-fail' },
      completion: new Promise((resolve) => {
        resolveDeploy = resolve
      })
    })

    const wf = makeSampleWorkflow()
    const { completion } = await WorkflowOrchestrator.startRun({ id: 'user-1', email: 'ops@example.com' }, wf, {
      triggeredBy: 'manual'
    })

    // Overlapping second run while first is active -> 409 ConflictError
    await expect(
      WorkflowOrchestrator.startRun({ id: 'user-1', email: 'ops@example.com' }, wf, { triggeredBy: 'rerun' })
    ).rejects.toBeInstanceOf(ConflictError)

    resolveDeploy({
      id: 'dep-fail',
      status: DeploymentStatus.ROLLED_BACK,
      releaseName: '20261205090100',
      commitSha: null
    })

    const finishedRun = await completion
    expect(finishedRun.status).toBe('failed')
    expect(finishedRun.steps.find((s) => s.key === 'deploy_release')?.status).toBe('failed')
    expect(finishedRun.steps.find((s) => s.key === 'setup_monitoring')?.status).toBe('skipped')
    expect(mockNotificationsSent[0]?.event).toBe('workflow.failed')
  })
})
