import type { EditableStackConfig, GeneratorOptions, PackageManager, StackFramework, StackLanguage } from '@lib/types'

export interface ManifestSamplePreset {
  id: string
  title: string
  subtitle: string
  files: string[]
  manifestName: string
  manifestContent: string
}

export const LANGUAGE_OPTIONS: Array<{ value: StackLanguage; label: string }> = [
  { value: 'typescript', label: 'TypeScript' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'php', label: 'PHP' },
  { value: 'python', label: 'Python' },
  { value: 'static', label: 'Static HTML' },
  { value: 'unknown', label: 'Khác / Chưa xác định' }
]

export const FRAMEWORK_OPTIONS: Array<{ value: StackFramework; label: string }> = [
  { value: 'express', label: 'Express.js' },
  { value: 'nestjs', label: 'NestJS' },
  { value: 'nextjs', label: 'Next.js' },
  { value: 'vite-react', label: 'Vite / React SPA' },
  { value: 'node', label: 'Node.js thuần' },
  { value: 'laravel', label: 'Laravel (PHP)' },
  { value: 'php', label: 'PHP thuần' },
  { value: 'fastapi', label: 'FastAPI (Python)' },
  { value: 'django', label: 'Django (Python)' },
  { value: 'flask', label: 'Flask (Python)' },
  { value: 'python', label: 'Python thuần' },
  { value: 'static', label: 'Website tĩnh (HTML/CSS)' },
  { value: 'unknown', label: 'Tuỳ chỉnh' }
]

export const PACKAGE_MANAGER_OPTIONS: Array<{ value: PackageManager; label: string }> = [
  { value: 'pnpm', label: 'pnpm' },
  { value: 'npm', label: 'npm' },
  { value: 'yarn', label: 'Yarn' },
  { value: 'composer', label: 'Composer (PHP)' },
  { value: 'pip', label: 'pip (Python)' },
  { value: 'none', label: 'Không dùng' }
]

export const DEFAULT_EDITABLE_STACK: EditableStackConfig = {
  language: 'typescript',
  framework: 'express',
  packageManager: 'pnpm',
  nodeVersion: '22',
  phpVersion: '8.3',
  pythonVersion: '3.12',
  installCommand: 'pnpm install --frozen-lockfile',
  buildCommand: 'pnpm run build',
  testCommand: 'pnpm run test',
  lintCommand: 'pnpm run lint',
  startCommand: 'node dist/index.js',
  appPort: 8080,
  buildOutputDir: 'dist',
  hasDocker: false,
  hasDockerCompose: false
}

export const DEFAULT_GENERATOR_OPTIONS: GeneratorOptions = {
  provider: 'github',
  deployTarget: 'shelldeck-webhook',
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
}

export const SAMPLE_MANIFEST_PRESETS: ManifestSamplePreset[] = [
  {
    id: 'express-pnpm',
    title: 'Express + TypeScript (pnpm)',
    subtitle: 'REST API Node 22, Vitest, ESLint',
    files: ['package.json', 'pnpm-lock.yaml', 'tsconfig.json', 'src/index.ts'],
    manifestName: 'package.json',
    manifestContent: JSON.stringify(
      {
        name: 'my-express-api',
        engines: { node: '>=22.0.0' },
        scripts: {
          lint: 'eslint .',
          test: 'vitest run',
          build: 'tsc -p tsconfig.build.json',
          start: 'node dist/index.js'
        },
        dependencies: { express: '^5.1.0' },
        devDependencies: { typescript: '^5.8.0', vitest: '^3.2.0' }
      },
      null,
      2
    )
  },
  {
    id: 'nextjs-npm',
    title: 'Next.js Fullstack (npm)',
    subtitle: 'App Router, React 19, Node 22',
    files: ['package.json', 'package-lock.json', 'next.config.mjs', 'tsconfig.json'],
    manifestName: 'package.json',
    manifestContent: JSON.stringify(
      {
        name: 'nextjs-portal',
        engines: { node: '22.x' },
        scripts: {
          lint: 'next lint',
          build: 'next build',
          start: 'next start'
        },
        dependencies: { next: '15.1.0', react: '19.0.0', 'react-dom': '19.0.0' },
        devDependencies: { typescript: '^5.8.0' }
      },
      null,
      2
    )
  },
  {
    id: 'vite-spa',
    title: 'Vite + React SPA (pnpm)',
    subtitle: 'Build tĩnh chạy trên Nginx + HTTPS',
    files: ['package.json', 'pnpm-lock.yaml', 'vite.config.ts', 'index.html'],
    manifestName: 'package.json',
    manifestContent: JSON.stringify(
      {
        name: 'shelldeck-spa',
        scripts: {
          lint: 'eslint .',
          build: 'tsc -b && vite build'
        },
        dependencies: { react: '^19.1.0', 'react-dom': '^19.1.0' },
        devDependencies: { vite: '^6.3.0', typescript: '^5.8.0' }
      },
      null,
      2
    )
  },
  {
    id: 'laravel-php',
    title: 'Laravel 11 (Composer)',
    subtitle: 'PHP 8.3 + Pest/Artisan test',
    files: ['composer.json', 'artisan', 'phpunit.xml'],
    manifestName: 'composer.json',
    manifestContent: JSON.stringify(
      {
        name: 'acme/laravel-shop',
        require: { php: '^8.3', 'laravel/framework': '^11.0' },
        'require-dev': { 'laravel/pint': '^1.15', 'pestphp/pest': '^3.0' }
      },
      null,
      2
    )
  },
  {
    id: 'fastapi-py',
    title: 'FastAPI (Python)',
    subtitle: 'Python 3.12, Uvicorn, Pytest, Ruff',
    files: ['requirements.txt', 'main.py'],
    manifestName: 'requirements.txt',
    manifestContent: 'fastapi==0.115.0\nuvicorn[standard]==0.32.0\npytest==8.3.3\nruff==0.7.0\n'
  }
]

export function extractGitHubRepoFromUrl(repoUrl: string | undefined): string {
  if (!repoUrl) return ''
  const ssh = repoUrl.match(/^git@github\.com:([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?$/i)
  if (ssh) return ssh[1]
  const https = repoUrl.match(/^https?:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?\/?$/i)
  if (https) return https[1]
  return ''
}
