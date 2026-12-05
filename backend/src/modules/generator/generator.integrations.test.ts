import { Readable } from 'node:stream'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ConflictError, ForbiddenError, NotFoundError } from '@common/errors'
import { CryptoService } from '@common/services'

const mockIntegrationStore = new Map<string, Record<string, unknown>>()

vi.mock('@modules/generator/generator-integration.repository', () => ({
  default: {
    findByUserId: vi.fn(async (userId: string) => mockIntegrationStore.get(userId) ?? null),
    upsertForUser: vi.fn(async (userId: string, patch: Record<string, unknown>) => {
      const prev = mockIntegrationStore.get(userId) ?? {
        userId,
        githubEncryptedToken: null,
        githubUsername: null,
        githubScopes: null,
        githubConnectedAt: null,
        aiEnabled: false,
        aiProvider: 'openai',
        aiModel: null,
        aiEncryptedApiKey: null
      }
      const next = { ...prev, ...patch }
      mockIntegrationStore.set(userId, next)
      return next
    }),
    deleteByUserId: vi.fn(async (userId: string) => {
      mockIntegrationStore.delete(userId)
    })
  }
}))

const mockFindProject = vi.fn()
vi.mock('@modules/projects/project.repository', () => ({
  default: {
    findByIdAndUserId: (...args: unknown[]) => mockFindProject(...args)
  }
}))

const mockFindHost = vi.fn()
vi.mock('@modules/hosts/host.repository', () => ({
  default: {
    findByIdAndUserId: (...args: unknown[]) => mockFindHost(...args)
  }
}))

const mockSftpList = vi.fn()
const mockSftpOpenReadStream = vi.fn()
vi.mock('@modules/sftp/sftp.service', () => ({
  default: {
    list: (...args: unknown[]) => mockSftpList(...args),
    openReadStream: (...args: unknown[]) => mockSftpOpenReadStream(...args)
  }
}))

vi.mock('@modules/webhooks/github-webhook.service', () => ({
  default: {
    handlePush: vi.fn(async () => ({ accepted: false, reason: 'pong' }))
  },
  signGitHubPayload: (secret: string, raw: Buffer) => `sha256=mock-${secret.length}-${raw.length}`
}))

import GeneratorAiService, { buildSanitizedAiPayload } from './generator-ai.service'
import GeneratorService from './generator.service'
import GitHubPrService, { computeUnifiedDiff, parseGitHubRepoSlug } from './github-pr.service'
import { detectStack } from './stack-detector'

const baseStack = detectStack({
  files: ['package.json', 'pnpm-lock.yaml'],
  contents: {
    'package.json': JSON.stringify({
      name: 'demo-app',
      scripts: { build: 'tsc', test: 'vitest run', start: 'node dist/index.js' },
      dependencies: { express: '^5.0.0' },
      devDependencies: { typescript: '^5.8.0' }
    })
  }
})

describe('Generator SFTP detection, GitHub PRs & BYOK AI (C03, C06, C07)', () => {
  beforeEach(() => {
    mockIntegrationStore.clear()
    vi.clearAllMocks()
    GitHubPrService.setTransportForTests(null)
    GitHubPrService.clearStateCacheForTests()
    GeneratorAiService.setTransportForTests(null)
  })

  afterEach(() => {
    GitHubPrService.setTransportForTests(null)
    GeneratorAiService.setTransportForTests(null)
  })

  it('detects stack via SFTP for an owned project and never reads .env files (C03)', async () => {
    mockFindProject.mockResolvedValue({
      id: 'proj-1',
      userId: 'user-1',
      hostId: 'host-1',
      name: 'jobviet-web',
      repoUrl: 'https://github.com/acme/jobviet-web.git',
      branch: 'main',
      deployPath: '/var/www/jobviet',
      webhookSecret: CryptoService.encrypt('whsec-1234567890123456')
    })
    mockFindHost.mockResolvedValue({ id: 'host-1', userId: 'user-1' })

    mockSftpList.mockResolvedValue({
      path: '/var/www/jobviet/current',
      entries: [
        { name: '.env', type: 'file', size: 200, modifiedAt: '', permissions: '', owner: '' },
        { name: 'package.json', type: 'file', size: 350, modifiedAt: '', permissions: '', owner: '' },
        { name: 'pnpm-lock.yaml', type: 'file', size: 12000, modifiedAt: '', permissions: '', owner: '' },
        { name: 'next.config.mjs', type: 'file', size: 120, modifiedAt: '', permissions: '', owner: '' }
      ]
    })

    mockSftpOpenReadStream.mockImplementation(async (_host: unknown, remotePath: string) => {
      if (remotePath.endsWith('package.json')) {
        const json = JSON.stringify({
          name: 'jobviet-web',
          engines: { node: '22.x' },
          scripts: { build: 'next build', start: 'next start' },
          dependencies: { next: '15.1.0', react: '19.0.0' }
        })
        return { stream: Readable.from([Buffer.from(json, 'utf8')]), size: json.length, fileName: 'package.json' }
      }
      throw new Error(`Unexpected SFTP read: ${remotePath}`)
    })

    const res = await GeneratorService.detect('user-1', {
      mode: 'project',
      projectId: '11111111-2222-4333-8444-555555555555'
    })

    expect(res.source).toBe('project')
    expect(res.stack.framework).toBe('nextjs')
    expect(res.stack.packageManager).toBe('pnpm')
    expect(res.projectSummary?.hasWebhookSecret).toBe(true)

    // Ensure `.env` was never opened over SFTP
    expect(mockSftpOpenReadStream).toHaveBeenCalledTimes(1)
    expect(mockSftpOpenReadStream.mock.calls[0][1]).toBe('/var/www/jobviet/current/package.json')
  })

  it('blocks IDOR when detecting stack for another user project (C03)', async () => {
    mockFindProject.mockResolvedValue(null)
    await expect(
      GeneratorService.detect('user-attacker', {
        mode: 'project',
        projectId: '11111111-2222-4333-8444-555555555555'
      })
    ).rejects.toBeInstanceOf(NotFoundError)
  })

  it('computes unified diff, refuses silent overwrite, opens shelldeck/ci-setup PR, and revokes cleanly (C06)', async () => {
    expect(parseGitHubRepoSlug('git@github.com:acme/demo.git')).toEqual({
      owner: 'acme',
      repo: 'demo',
      fullName: 'acme/demo'
    })

    const diff = computeUnifiedDiff('.github/workflows/ci.yml', 'name: Old CI\n', 'name: New CI\n')
    expect(diff).toContain('-name: Old CI')
    expect(diff).toContain('+name: New CI')

    // Seed encrypted GitHub token for user-1
    mockIntegrationStore.set('user-1', {
      userId: 'user-1',
      githubEncryptedToken: CryptoService.encrypt('gho_test_oauth_token_secret'),
      githubUsername: 'octocat',
      githubScopes: 'public_repo',
      githubConnectedAt: new Date(),
      aiEnabled: false,
      aiProvider: 'openai',
      aiModel: null,
      aiEncryptedApiKey: null
    })

    const existingCiYaml =
      'name: Legacy CI\non:\n  push:\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo ok\n'
    const newCiYaml =
      'name: CI\non:\n  push:\n    branches:\n      - "main"\njobs:\n  ci:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n'
    const newDocker = 'FROM node:22-alpine AS runner\nWORKDIR /app\nCOPY . .\nCMD ["node", "index.js"]\n'

    const transportCalls: string[] = []
    GitHubPrService.setTransportForTests(async (req) => {
      transportCalls.push(`${req.method} ${req.url}`)

      if (req.method === 'GET' && req.url === 'https://api.github.com/repos/acme/demo') {
        return { status: 200, data: { default_branch: 'main' } }
      }
      if (req.method === 'GET' && req.url.includes('/contents/.github/workflows/ci.yml')) {
        return {
          status: 200,
          data: { content: Buffer.from(existingCiYaml, 'utf8').toString('base64') }
        }
      }
      if (req.method === 'GET' && req.url.includes('/contents/Dockerfile')) {
        return { status: 404, data: { message: 'Not Found' } }
      }
      if (req.method === 'GET' && req.url.endsWith('/git/ref/heads/main')) {
        return { status: 200, data: { object: { sha: 'base-commit-sha-1' } } }
      }
      if (req.method === 'GET' && req.url.endsWith('/git/commits/base-commit-sha-1')) {
        return { status: 200, data: { tree: { sha: 'base-tree-sha-1' } } }
      }
      if (req.method === 'GET' && req.url.includes('/git/ref/heads/shelldeck%2Fci-setup')) {
        return { status: 404, data: {} }
      }
      if (req.method === 'POST' && req.url.endsWith('/git/blobs')) {
        return { status: 201, data: { sha: 'blob-sha-1' } }
      }
      if (req.method === 'POST' && req.url.endsWith('/git/trees')) {
        return { status: 201, data: { sha: 'new-tree-sha-1' } }
      }
      if (req.method === 'POST' && req.url.endsWith('/git/commits')) {
        return { status: 201, data: { sha: 'new-commit-sha-1' } }
      }
      if (req.method === 'POST' && req.url.endsWith('/git/refs')) {
        return { status: 201, data: { ref: 'refs/heads/shelldeck/ci-setup' } }
      }
      if (req.method === 'POST' && req.url.endsWith('/pulls')) {
        return { status: 201, data: { html_url: 'https://github.com/acme/demo/pull/42', number: 42 } }
      }
      return { status: 200, data: {} }
    })

    // 1. Check conflicts returns unified diff for existing `.github/workflows/ci.yml`
    const conflictRes = await GitHubPrService.checkConflicts('user-1', {
      repo: 'acme/demo',
      files: [
        { path: '.github/workflows/ci.yml', content: newCiYaml },
        { path: 'Dockerfile', content: newDocker }
      ]
    })
    expect(conflictRes.conflicts).toHaveLength(1)
    expect(conflictRes.conflicts[0].path).toBe('.github/workflows/ci.yml')
    expect(conflictRes.conflicts[0].diff).toContain('-name: Legacy CI')

    // 2. Attempting to create PR without resolving conflict refuses with 409 ConflictError
    await expect(
      GitHubPrService.createPullRequest('user-1', {
        repo: 'acme/demo',
        branchName: 'shelldeck/ci-setup',
        title: 'ci: setup pipeline',
        body: 'Generated by ShellDeck',
        files: [
          { path: '.github/workflows/ci.yml', content: newCiYaml },
          { path: 'Dockerfile', content: newDocker }
        ],
        overwritePaths: [],
        skipPaths: []
      })
    ).rejects.toBeInstanceOf(ConflictError)

    // 3. Skipping existing file commits only Dockerfile onto `shelldeck/ci-setup` and opens PR #42
    const pr = await GitHubPrService.createPullRequest('user-1', {
      repo: 'acme/demo',
      branchName: 'shelldeck/ci-setup',
      title: 'ci: setup pipeline',
      body: 'Generated by ShellDeck',
      files: [
        { path: '.github/workflows/ci.yml', content: newCiYaml },
        { path: 'Dockerfile', content: newDocker }
      ],
      overwritePaths: [],
      skipPaths: ['.github/workflows/ci.yml']
    })

    expect(pr.branchName).toBe('shelldeck/ci-setup')
    expect(pr.prNumber).toBe(42)
    expect(pr.committedFiles).toEqual(['Dockerfile'])
    expect(pr.skippedFiles).toEqual(['.github/workflows/ci.yml'])

    // 4. Revoking deletes stored data completely
    await GitHubPrService.revoke('user-1')
    const afterRevoke = await GitHubPrService.getStatus('user-1')
    expect(afterRevoke.connected).toBe(false)
    expect(afterRevoke.username).toBeNull()
    expect(mockIntegrationStore.has('user-1')).toBe(false)
  })

  it('keeps BYOK AI disabled by default, makes zero outbound calls when off, redacts manifests, and validates AI output (C07)', async () => {
    const aiSpy = vi.fn()
    GeneratorAiService.setTransportForTests(aiSpy)

    // 1. Default OFF
    const initial = await GeneratorAiService.getSettings('user-1')
    expect(initial.enabled).toBe(false)
    expect(initial.hasApiKey).toBe(false)

    const sampleBody = {
      stack: baseStack,
      options: {
        provider: 'github' as const,
        deployTarget: 'shelldeck-webhook' as const,
        branch: 'main',
        enableCache: true,
        enableTests: true,
        enableLint: true,
        includeDockerfile: true,
        includeDockerCompose: true,
        includeNginx: true,
        includePm2: true,
        domain: 'example.com',
        deployPath: '/var/www/app'
      },
      files: ['package.json', '.env', '.env.production', 'config/secrets.json', 'Dockerfile'],
      contents: {
        '.env': 'DB_PASS=ultra-secret-password',
        'package.json': JSON.stringify({
          name: 'demo',
          scripts: { start: 'node index.js', deploy: 'curl https://admin:supersecret@internal.host/hook' },
          dependencies: { express: '^5.0.0' },
          privateToken: 'ghp_1234567890abcdefghijklmnopqrstuvwxyzABCD'
        }),
        Dockerfile: 'FROM node:22-alpine\nENV API_SECRET=topsecretvalue\n'
      }
    }

    // 2. Calling suggest while disabled throws ForbiddenError with ZERO outbound HTTP requests!
    await expect(GeneratorAiService.suggest('user-1', sampleBody)).rejects.toBeInstanceOf(ForbiddenError)
    expect(aiSpy).not.toHaveBeenCalled()

    // 3. Sanitized payload strips .env, secret files, private fields, URL credentials, and Dockerfile ENV values
    const sanitized = buildSanitizedAiPayload(sampleBody)
    const serialized = JSON.stringify(sanitized)
    expect(sanitized.fileList).toEqual(['package.json', 'Dockerfile'])
    expect(serialized).not.toContain('ultra-secret-password')
    expect(serialized).not.toContain('supersecret')
    expect(serialized).not.toContain('topsecretvalue')
    expect(serialized).not.toContain('ghp_1234567890')
    expect(serialized).toContain('ENV API_SECRET=<REDACTED>')

    // 4. Enable AI with user API key (stored encrypted, never returned)
    const updated = await GeneratorAiService.updateSettings('user-1', {
      enabled: true,
      provider: 'openai',
      apiKey: 'sk-user-owned-api-key-12345678901234567890'
    })
    expect(updated.enabled).toBe(true)
    expect(updated.hasApiKey).toBe(true)
    expect(JSON.stringify(updated)).not.toContain('sk-user-owned')

    // 5. Invalid YAML from AI is blocked by validator before reaching the caller
    aiSpy.mockResolvedValueOnce({
      status: 200,
      data: {
        choices: [
          {
            message: {
              content: JSON.stringify({
                files: [{ path: '.github/workflows/ci.yml', content: 'name: Broken\non: [push\njobs: {}' }],
                notes: []
              })
            }
          }
        ]
      }
    })
    await expect(GeneratorAiService.suggest('user-1', sampleBody)).rejects.toThrow(/validation/i)

    // 6. Valid AI YAML passes validation and returns cleanly
    aiSpy.mockResolvedValueOnce({
      status: 200,
      data: {
        choices: [
          {
            message: {
              content: JSON.stringify({
                files: [
                  {
                    path: '.github/workflows/ci.yml',
                    category: 'ci',
                    description: 'AI optimized CI',
                    content:
                      'name: CI\non:\n  push:\n    branches:\n      - "main"\njobs:\n  ci:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm test\n'
                  }
                ],
                notes: ['Added caching recommendation']
              })
            }
          }
        ]
      }
    })
    const validSuggestion = await GeneratorAiService.suggest('user-1', sampleBody)
    expect(validSuggestion.files).toHaveLength(1)
    expect(validSuggestion.notes).toEqual(['Added caching recommendation'])

    // 7. Turning AI off again immediately stops outbound calls
    await GeneratorAiService.updateSettings('user-1', {
      enabled: false,
      provider: 'openai'
    })
    aiSpy.mockClear()
    await expect(GeneratorAiService.suggest('user-1', sampleBody)).rejects.toBeInstanceOf(ForbiddenError)
    expect(aiSpy).not.toHaveBeenCalled()
  })
})
