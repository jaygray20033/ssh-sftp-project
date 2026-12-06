import { describe, expect, it } from 'vitest'

import { detectStack } from './stack-detector'

describe('detectStack (C01)', () => {
  it('detects Express + TypeScript + pnpm with engines.node and scripts', () => {
    const result = detectStack({
      files: ['package.json', 'pnpm-lock.yaml', 'tsconfig.json', 'src/index.ts'],
      contents: {
        'package.json': JSON.stringify({
          name: 'api-server',
          engines: { node: '>=22.0.0' },
          scripts: {
            build: 'tsc -p tsconfig.build.json',
            test: 'vitest run',
            lint: 'eslint .',
            start: 'node dist/index.js'
          },
          dependencies: { express: '^5.0.0' },
          devDependencies: { typescript: '^5.8.0', vitest: '^3.2.0' }
        })
      }
    })

    expect(result.language).toBe('typescript')
    expect(result.framework).toBe('express')
    expect(result.packageManager).toBe('pnpm')
    expect(result.nodeVersion).toBe('22')
    expect(result.runtimeVersion).toBe('22')
    expect(result.installCommand).toBe('pnpm install --frozen-lockfile')
    expect(result.buildCommand).toBe('pnpm run build')
    expect(result.testCommand).toBe('pnpm run test')
    expect(result.lintCommand).toBe('pnpm run lint')
    expect(result.startCommand).toBe('pnpm run start')
    expect(result.hasTypeScript).toBe(true)
    expect(result.hasDocker).toBe(false)
  })

  it('detects NestJS + Yarn + Docker', () => {
    const result = detectStack({
      files: ['package.json', 'yarn.lock', 'nest-cli.json', 'Dockerfile', 'docker-compose.yml'],
      contents: {
        'package.json': JSON.stringify({
          name: 'billing-service',
          scripts: {
            build: 'nest build',
            test: 'jest',
            'start:prod': 'node dist/main'
          },
          dependencies: { '@nestjs/core': '^10.4.0', '@nestjs/common': '^10.4.0' },
          devDependencies: { typescript: '^5.5.0' }
        }),
        Dockerfile: 'FROM node:20-alpine AS builder\nWORKDIR /app\n'
      }
    })

    expect(result.language).toBe('typescript')
    expect(result.framework).toBe('nestjs')
    expect(result.packageManager).toBe('yarn')
    expect(result.nodeVersion).toBe('20')
    expect(result.buildCommand).toBe('yarn build')
    expect(result.testCommand).toBe('yarn test')
    expect(result.startCommand).toBe('yarn start:prod')
    expect(result.hasDocker).toBe(true)
    expect(result.hasDockerCompose).toBe(true)
  })

  it('detects Next.js + npm + .nvmrc and ignores placeholder npm test script', () => {
    const result = detectStack({
      files: ['package.json', 'package-lock.json', '.nvmrc', 'next.config.mjs'],
      contents: {
        '.nvmrc': 'v20.12.2\n',
        'package.json': JSON.stringify({
          name: 'marketing-web',
          scripts: {
            dev: 'next dev',
            build: 'next build',
            start: 'next start',
            test: 'echo "Error: no test specified" && exit 1'
          },
          dependencies: { next: '15.1.0', react: '19.0.0', 'react-dom': '19.0.0' }
        })
      }
    })

    expect(result.language).toBe('javascript')
    expect(result.framework).toBe('nextjs')
    expect(result.packageManager).toBe('npm')
    expect(result.nodeVersion).toBe('20.12')
    expect(result.installCommand).toBe('npm ci')
    expect(result.buildCommand).toBe('npm run build')
    expect(result.testCommand).toBeNull()
    expect(result.startCommand).toBe('npm run start')
    expect(result.buildOutputDir).toBe('.next')
  })

  it('detects Vite + React SPA', () => {
    const result = detectStack({
      files: ['package.json', 'pnpm-lock.yaml', 'vite.config.ts', 'index.html'],
      contents: {
        'package.json': JSON.stringify({
          name: 'spa-dashboard',
          scripts: { build: 'tsc -b && vite build', lint: 'eslint .' },
          dependencies: { react: '^19.1.0', 'react-dom': '^19.1.0' },
          devDependencies: { vite: '^6.3.0', typescript: '^5.8.0' }
        })
      }
    })

    expect(result.language).toBe('typescript')
    expect(result.framework).toBe('vite-react')
    expect(result.packageManager).toBe('pnpm')
    expect(result.appPort).toBe(80)
    expect(result.startCommand).toBeNull()
    expect(result.buildOutputDir).toBe('dist')
  })

  it('detects Laravel PHP project even when Vite package.json is also present', () => {
    const result = detectStack({
      files: ['composer.json', 'artisan', 'package.json', 'pnpm-lock.yaml'],
      contents: {
        'composer.json': JSON.stringify({
          name: 'laravel/laravel',
          require: { php: '^8.2', 'laravel/framework': '^11.0' },
          'require-dev': { 'laravel/pint': '^1.13', 'pestphp/pest': '^3.0' }
        }),
        'package.json': JSON.stringify({
          private: true,
          scripts: { build: 'vite build' },
          devDependencies: { vite: '^5.0.0' }
        })
      }
    })

    expect(result.language).toBe('php')
    expect(result.framework).toBe('laravel')
    expect(result.packageManager).toBe('composer')
    expect(result.phpVersion).toBe('8.2')
    expect(result.testCommand).toBe('php artisan test')
    expect(result.lintCommand).toBe('vendor/bin/pint --test')
    expect(result.buildCommand).toBe('pnpm install --frozen-lockfile && pnpm run build')
  })

  it('detects Python FastAPI project with pytest and ruff', () => {
    const result = detectStack({
      files: ['requirements.txt', '.python-version', 'main.py'],
      contents: {
        '.python-version': '3.11.8\n',
        'requirements.txt': 'fastapi==0.115.0\nuvicorn[standard]==0.32.0\npytest==8.3.3\nruff==0.7.0\n'
      }
    })

    expect(result.language).toBe('python')
    expect(result.framework).toBe('fastapi')
    expect(result.packageManager).toBe('pip')
    expect(result.pythonVersion).toBe('3.11')
    expect(result.testCommand).toBe('pytest')
    expect(result.lintCommand).toBe('ruff check .')
    expect(result.startCommand).toContain('uvicorn main:app')
  })

  it('detects Static HTML site when only index.html + assets exist', () => {
    const result = detectStack({
      files: ['index.html', 'styles.css', 'app.js']
    })

    expect(result.language).toBe('static')
    expect(result.framework).toBe('static')
    expect(result.packageManager).toBe('none')
    expect(result.appPort).toBe(80)
  })

  it('detects pnpm fullstack monorepo (apps/api NestJS + apps/web Vite + nested infra/docker-compose.prod.yml)', () => {
    const result = detectStack({
      files: [
        'package.json',
        'pnpm-lock.yaml',
        'pnpm-workspace.yaml',
        'tsconfig.base.json',
        'apps/api/package.json',
        'apps/api/Dockerfile',
        'apps/web/package.json',
        'apps/web/Dockerfile',
        'infra/docker-compose.prod.yml',
        'infra/scripts/build-images.sh'
      ],
      contents: {
        'package.json': JSON.stringify({
          name: 'cvc',
          private: true,
          packageManager: 'pnpm@10.12.4',
          engines: { node: '>=22' },
          scripts: { build: 'pnpm -r build', test: 'pnpm -r test' }
        }),
        'apps/api/package.json': JSON.stringify({
          name: 'api',
          scripts: { build: 'prisma generate && nest build', start: 'node dist/main.js' },
          dependencies: { '@nestjs/core': '^10.4.15', '@prisma/client': '^5.22.0' }
        }),
        'apps/web/package.json': JSON.stringify({
          name: 'web',
          scripts: { build: 'vite build' },
          dependencies: { react: '^18.3.1' },
          devDependencies: { vite: '^5.4.11' }
        })
      }
    })

    expect(result.framework).toBe('nestjs')
    expect(result.packageManager).toBe('pnpm')
    expect(result.nodeVersion).toBe('22')
    expect(result.isMonorepo).toBe(true)
    expect(result.hasDocker).toBe(true)
    expect(result.hasDockerCompose).toBe(true)
    expect(result.composeFilePath).toBe('infra/docker-compose.prod.yml')
    expect(result.buildImagesScript).toBe('infra/scripts/build-images.sh')
    expect(result.startCommand).toBe('node apps/api/dist/main.js')
    expect(result.frontendDistDir).toBe('apps/web/dist')
  })

  it('returns unknown safely without throwing on strange files or corrupted JSON', () => {
    const result = detectStack({
      files: ['README.txt', 'Makefile', 'package.json'],
      contents: {
        'package.json': '{not-valid-json<<<'
      }
    })

    expect(result.language).toBe('unknown')
    expect(result.framework).toBe('unknown')
    expect(result.packageManager).toBe('none')
  })
})
