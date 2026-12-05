import fs from 'node:fs'
import path from 'node:path'

import { CI_PROVIDERS, DEPLOY_TARGETS } from '@common/constants/generator.constant'

import { validateGeneratedFiles } from './generator-validator'
import { detectStack } from './stack-detector'
import { renderGeneratorPreview, type EditableStackConfig } from './template.engine'

const outRoot = process.argv[2] ? path.resolve(process.argv[2]) : null

const STACK_FIXTURES: Array<{ slug: string; stack: EditableStackConfig }> = [
  {
    slug: 'express-pnpm',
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
    slug: 'nextjs-npm',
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
    slug: 'vite-spa',
    stack: detectStack({
      files: ['package.json', 'pnpm-lock.yaml', 'vite.config.ts'],
      contents: {
        'package.json': JSON.stringify({
          name: 'spa',
          scripts: { build: 'vite build' },
          dependencies: { react: '^19.0.0' },
          devDependencies: { vite: '^6.0.0', typescript: '^5.8.0' }
        })
      }
    })
  },
  {
    slug: 'laravel-php',
    stack: detectStack({
      files: ['composer.json', 'artisan'],
      contents: {
        'composer.json': JSON.stringify({
          require: { php: '^8.3', 'laravel/framework': '^11.0' }
        })
      }
    })
  },
  {
    slug: 'fastapi-python',
    stack: detectStack({
      files: ['requirements.txt'],
      contents: {
        'requirements.txt': 'fastapi==0.115.0\nuvicorn==0.32.0\npytest==8.3.3\n'
      }
    })
  }
]

let comboCount = 0

for (const { slug, stack } of STACK_FIXTURES) {
  for (const provider of CI_PROVIDERS) {
    for (const deployTarget of DEPLOY_TARGETS) {
      comboCount++
      const rendered = renderGeneratorPreview(stack, {
        provider,
        deployTarget,
        branch: 'main',
        enableCache: true,
        enableTests: true,
        enableLint: true,
        includeDockerfile: true,
        includeDockerCompose: true,
        includeNginx: true,
        includePm2: true,
        domain: 'app.example.com',
        deployPath: '/var/www/app',
        appName: slug
      })

      const validation = validateGeneratedFiles(rendered.files)
      if (!validation.valid) {
        process.stderr.write(
          `Validation failed for ${slug}/${provider}/${deployTarget}: ${JSON.stringify(validation.issues)}\n`
        )
        process.exit(1)
      }

      if (outRoot) {
        const comboDir = path.join(outRoot, `${slug}-${provider}-${deployTarget}`)
        for (const file of rendered.files) {
          const dest = path.join(comboDir, file.path)
          fs.mkdirSync(path.dirname(dest), { recursive: true })
          fs.writeFileSync(dest, file.content, 'utf8')
        }
      }
    }
  }
}

process.stdout.write(`Verified ${comboCount} generator combinations successfully.\n`)
