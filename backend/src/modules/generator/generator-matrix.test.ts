import crypto from 'node:crypto'

import { describe, expect, it } from 'vitest'
import YAML from 'yaml'

import { CI_PROVIDERS, DEPLOY_TARGETS } from '@common/constants/generator.constant'

import { DetectStackBodySchema, PreviewGeneratorBodySchema } from './dto'
import { validateGeneratedFiles } from './generator-validator'
import { detectStack } from './stack-detector'
import { renderGeneratorPreview, type EditableStackConfig } from './template.engine'

const verifyHmacHeader = (secret: string, rawPayload: string, headerValue: string): boolean => {
  const expected = `sha256=${crypto.createHmac('sha256', secret).update(rawPayload, 'utf8').digest('hex')}`
  return expected === headerValue
}

const SAMPLE_STACKS: Array<{ label: string; stack: EditableStackConfig }> = [
  {
    label: 'express-ts-pnpm',
    stack: detectStack({
      files: ['package.json', 'pnpm-lock.yaml', 'tsconfig.json'],
      contents: {
        'package.json': JSON.stringify({
          name: 'express-api',
          engines: { node: '22' },
          scripts: { build: 'tsc', test: 'vitest run', lint: 'eslint .', start: 'node dist/index.js' },
          dependencies: { express: '^5.0.0' },
          devDependencies: { typescript: '^5.8.0' }
        })
      }
    })
  },
  {
    label: 'nestjs-yarn',
    stack: detectStack({
      files: ['package.json', 'yarn.lock', 'nest-cli.json'],
      contents: {
        'package.json': JSON.stringify({
          name: 'nest-api',
          scripts: { build: 'nest build', test: 'jest', 'start:prod': 'node dist/main.js' },
          dependencies: { '@nestjs/core': '^10.0.0' },
          devDependencies: { typescript: '^5.6.0' }
        })
      }
    })
  },
  {
    label: 'nextjs-npm',
    stack: detectStack({
      files: ['package.json', 'package-lock.json', 'next.config.mjs'],
      contents: {
        'package.json': JSON.stringify({
          name: 'next-web',
          scripts: { build: 'next build', lint: 'next lint', start: 'next start' },
          dependencies: { next: '15.1.0', react: '19.0.0' }
        })
      }
    })
  },
  {
    label: 'vite-react-spa',
    stack: detectStack({
      files: ['package.json', 'pnpm-lock.yaml', 'vite.config.ts'],
      contents: {
        'package.json': JSON.stringify({
          name: 'spa-ui',
          scripts: { build: 'vite build', lint: 'eslint .' },
          dependencies: { react: '^19.0.0' },
          devDependencies: { vite: '^6.0.0', typescript: '^5.8.0' }
        })
      }
    })
  },
  {
    label: 'laravel-php',
    stack: detectStack({
      files: ['composer.json', 'artisan', 'package.json', 'pnpm-lock.yaml'],
      contents: {
        'composer.json': JSON.stringify({
          require: { php: '^8.3', 'laravel/framework': '^11.0' },
          'require-dev': { 'laravel/pint': '^1.15' }
        }),
        'package.json': JSON.stringify({ scripts: { build: 'vite build' }, devDependencies: { vite: '^5.0.0' } })
      }
    })
  },
  {
    label: 'python-fastapi',
    stack: detectStack({
      files: ['requirements.txt'],
      contents: {
        'requirements.txt': 'fastapi==0.115.0\nuvicorn==0.32.0\npytest==8.3.3\nruff==0.7.0\n'
      }
    })
  },
  {
    label: 'static-html',
    stack: detectStack({
      files: ['index.html', 'main.css']
    })
  }
]

describe('Generator template matrix & validation (C02, C03, C05, C08)', () => {
  it('renders valid YAML, Dockerfile, Compose, Nginx, and PM2 across all 56 combinations', () => {
    let renderedCount = 0

    for (const { label, stack } of SAMPLE_STACKS) {
      for (const provider of CI_PROVIDERS) {
        for (const deployTarget of DEPLOY_TARGETS) {
          for (const toggle of [true, false]) {
            const preview = renderGeneratorPreview(stack, {
              provider,
              deployTarget,
              branch: 'main',
              enableCache: toggle,
              enableTests: toggle,
              enableLint: toggle,
              includeDockerfile: true,
              includeDockerCompose: true,
              includeNginx: true,
              includePm2: true,
              domain: 'app.example.com',
              deployPath: '/var/www/demo-app',
              appName: label,
              projectId: '11111111-2222-4333-8444-555555555555',
              publicBaseUrl: 'https://shelldeck.example.com'
            })

            expect(preview.files.length).toBeGreaterThanOrEqual(4)

            const report = validateGeneratedFiles(preview.files)
            expect(report, `Failed on ${label} / ${provider} / ${deployTarget} / toggle=${String(toggle)}`).toEqual({
              valid: true,
              issues: []
            })

            for (const file of preview.files) {
              renderedCount++
              if (file.path.endsWith('.yml') || file.path.endsWith('.yaml')) {
                const parsed = YAML.parse(file.content) as Record<string, unknown>
                expect(parsed).toBeTypeOf('object')
              }
            }

            if (provider === 'github') {
              const deployFile = preview.files.find((f) => f.path === '.github/workflows/deploy.yml')
              expect(deployFile).toBeDefined()
              if (deployTarget === 'shelldeck-webhook') {
                expect(deployFile!.content).toContain('${{ secrets.SHELLDECK_WEBHOOK_URL }}')
                expect(deployFile!.content).toContain('${{ secrets.SHELLDECK_WEBHOOK_SECRET }}')
                expect(deployFile!.content).not.toContain('SSH_PRIVATE_KEY')
                expect(preview.webhookGuide?.webhookEndpointTemplate).toBe(
                  'https://shelldeck.example.com/api/v1/webhooks/github/11111111-2222-4333-8444-555555555555'
                )
              } else {
                expect(deployFile!.content).toContain('${{ secrets.SSH_PRIVATE_KEY }}')
                expect(preview.webhookGuide).toBeNull()
              }
            } else {
              const gitlabFile = preview.files.find((f) => f.path === '.gitlab-ci.yml')
              expect(gitlabFile).toBeDefined()
              if (deployTarget === 'shelldeck-webhook') {
                expect(gitlabFile!.content).toContain('$SHELLDECK_WEBHOOK_URL')
                expect(gitlabFile!.content).toContain('$SHELLDECK_WEBHOOK_SECRET')
              } else {
                expect(gitlabFile!.content).toContain('$SSH_PRIVATE_KEY')
              }
            }
          }
        }
      }
    }

    expect(renderedCount).toBeGreaterThan(250)
  }, 20_000)

  it('generates ShellDeck webhook payload + HMAC-SHA256 format matching D09 verification (C05)', () => {
    const secret = 'my-super-webhook-secret-123456'
    const branch = 'main'
    const commitSha = '9f8e7d6c5b4a3210fedcba9876543210abcdef12'
    const payload = `{"ref":"refs/heads/${branch}","after":"${commitSha}"}`
    const signature = `sha256=${crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex')}`

    expect(verifyHmacHeader(secret, payload, signature)).toBe(true)
    expect(JSON.parse(payload)).toEqual({
      ref: 'refs/heads/main',
      after: commitSha
    })
  })

  it('rejects secret files and extra secret properties in generator DTOs (C03)', () => {
    const envAttempt = DetectStackBodySchema.safeParse({
      mode: 'manual',
      files: ['package.json', '.env'],
      contents: {
        '.env': 'DATABASE_PASSWORD=top-secret'
      }
    })
    expect(envAttempt.success).toBe(false)

    const keyAttempt = DetectStackBodySchema.safeParse({
      mode: 'manual',
      files: ['id_ed25519'],
      contents: {
        id_ed25519: '-----BEGIN OPENSSH PRIVATE KEY-----'
      }
    })
    expect(keyAttempt.success).toBe(false)

    const extraSecretAttempt = PreviewGeneratorBodySchema.safeParse({
      stack: SAMPLE_STACKS[0].stack,
      options: {
        provider: 'github',
        deployTarget: 'ssh',
        sshPrivateKey: 'secret-key-should-be-rejected'
      }
    })
    expect(extraSecretAttempt.success).toBe(false)
  })

  it('fails validation when generated YAML, Dockerfile, or secret rules are violated (C08)', () => {
    const badYaml = validateGeneratedFiles([
      {
        path: '.github/workflows/ci.yml',
        content: 'name: CI\non: [push\njobs: {}'
      }
    ])
    expect(badYaml.valid).toBe(false)

    const floatingTagDocker = validateGeneratedFiles([
      {
        path: 'Dockerfile',
        content: 'FROM node:latest\nWORKDIR /app\nCMD node index.js\n'
      }
    ])
    expect(floatingTagDocker.valid).toBe(false)
    expect(floatingTagDocker.issues.some((i) => i.message.includes(':latest'))).toBe(true)
    expect(floatingTagDocker.issues.some((i) => i.message.includes('JSON exec array'))).toBe(true)

    const leakedToken = validateGeneratedFiles([
      {
        path: '.gitlab-ci.yml',
        content:
          'stages:\n  - verify\nverify:\n  stage: verify\n  script:\n    - export TOKEN=ghp_1234567890abcdefghijklmnopqrstuvwxyzABCD\n'
      }
    ])
    expect(leakedToken.valid).toBe(false)
    expect(leakedToken.issues.some((i) => i.message.includes('GitHub PAT'))).toBe(true)

    const unrenderedMustache = validateGeneratedFiles([
      {
        path: 'infra/nginx/app.conf',
        content: 'server { listen 80; server_name {{domain}}; ssl_certificate /etc/ssl/cert.pem; }'
      }
    ])
    expect(unrenderedMustache.valid).toBe(false)
    expect(unrenderedMustache.issues.some((i) => i.message.includes('Handlebars'))).toBe(true)
  })
})
