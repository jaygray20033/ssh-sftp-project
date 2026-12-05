import fs from 'node:fs'
import path from 'node:path'

import Handlebars, { type TemplateDelegate } from 'handlebars'

import type {
  CiProvider,
  DeployTarget,
  GeneratedFileCategory,
  PackageManager,
  StackFramework,
  StackLanguage
} from '@common/constants/generator.constant'
import { AppError } from '@common/errors'

import { validateGeneratedFiles } from './generator-validator'

export interface EditableStackConfig {
  language: StackLanguage
  framework: StackFramework
  packageManager: PackageManager
  nodeVersion: string
  phpVersion: string
  pythonVersion: string
  installCommand: string | null
  buildCommand: string | null
  testCommand: string | null
  lintCommand: string | null
  startCommand: string | null
  appPort: number
  buildOutputDir: string | null
  hasDocker: boolean
  hasDockerCompose: boolean
}

export interface GeneratorOptions {
  provider: CiProvider
  deployTarget: DeployTarget
  branch: string
  nodeVersion?: string
  enableCache: boolean
  enableTests: boolean
  enableLint: boolean
  includeDockerfile: boolean
  includeDockerCompose: boolean
  includeNginx: boolean
  includePm2: boolean
  domain: string
  deployPath: string
  appName?: string
  projectId?: string
  publicBaseUrl?: string
}

export interface RenderedGeneratorFile {
  path: string
  content: string
  category: GeneratedFileCategory
  description: string
}

export interface RequiredCiSecret {
  name: string
  description: string
  placeholder: string
}

export interface WebhookSetupGuide {
  webhookEndpointTemplate: string
  steps: string[]
}

export interface GeneratorPreviewResult {
  files: RenderedGeneratorFile[]
  requiredSecrets: RequiredCiSecret[]
  webhookGuide: WebhookSetupGuide | null
}

type TemplateFileName =
  | 'github-ci.yml.hbs'
  | 'github-deploy.yml.hbs'
  | 'gitlab-ci.yml.hbs'
  | 'Dockerfile.hbs'
  | 'docker-compose.yml.hbs'
  | 'nginx.conf.hbs'
  | 'ecosystem.config.js.hbs'

const TEMPLATES_DIR = path.resolve(__dirname, '../../assets/templates/generator')

const hbs = Handlebars.create()

hbs.registerHelper('ghSecret', (secretName: unknown) => {
  const safeName = String(secretName ?? '').replace(/[^A-Z0-9_]/gi, '')
  return `\${{ secrets.${safeName} }}`
})

hbs.registerHelper('ghExpr', (expr: unknown) => {
  const safeExpr = String(expr ?? '').trim()
  return `\${{ ${safeExpr} }}`
})

const compiledCache = new Map<TemplateFileName, TemplateDelegate>()

const getCompiledTemplate = (fileName: TemplateFileName): TemplateDelegate => {
  const cached = compiledCache.get(fileName)
  if (cached) return cached

  const fullPath = path.join(TEMPLATES_DIR, fileName)
  const source = fs.readFileSync(fullPath, 'utf8')
  const compiled = hbs.compile(source, { noEscape: true })
  compiledCache.set(fileName, compiled)
  return compiled
}

const FRAMEWORK_LABELS: Record<StackFramework, string> = {
  express: 'Express',
  nestjs: 'NestJS',
  nextjs: 'Next.js',
  'vite-react': 'Vite / React',
  node: 'Node.js',
  laravel: 'Laravel',
  php: 'PHP',
  fastapi: 'FastAPI',
  django: 'Django',
  flask: 'Flask',
  python: 'Python',
  static: 'Static HTML',
  unknown: 'Generic Project'
}

const sanitizeDockerVersionTag = (raw: string | undefined, fallback: string): string => {
  if (!raw) return fallback
  const match = raw.trim().match(/^v?(\d+(?:\.\d+)?)/)
  return match ? match[1] : fallback
}

const buildDockerCmdJson = (startCommand: string | null, stack: EditableStackConfig): string => {
  if (startCommand && startCommand.trim().length > 0) {
    // If chained shell operators exist, invoke via sh -c in JSON array form so hadolint DL3025 stays happy.
    if (/[|&;<>]/.test(startCommand)) {
      return JSON.stringify(['sh', '-c', startCommand.trim()])
    }
    const tokens = startCommand.trim().split(/\s+/).filter(Boolean)
    if (tokens.length > 0) {
      return JSON.stringify(tokens)
    }
  }

  if (stack.language === 'python') {
    return JSON.stringify(['python', 'main.py'])
  }
  return JSON.stringify(['node', 'dist/index.js'])
}

const resolveNodeCacheMode = (pm: PackageManager): string | null => {
  if (pm === 'pnpm' || pm === 'yarn' || pm === 'npm') return pm
  return null
}

const resolveGitlabCachePath = (pm: PackageManager, language: StackLanguage): string | null => {
  if (pm === 'pnpm') return '.pnpm-store/'
  if (pm === 'yarn') return '.yarn/cache/'
  if (pm === 'npm') return 'node_modules/'
  if (language === 'php') return 'vendor/'
  if (language === 'python') return '.cache/pip/'
  return null
}

const resolveGitlabImage = (language: StackLanguage, nodeTag: string, phpTag: string, pythonTag: string): string => {
  if (language === 'typescript' || language === 'javascript') return `node:${nodeTag}-alpine`
  if (language === 'php') return `composer:2.8`
  if (language === 'python') return `python:${pythonTag}-slim`
  return `alpine:3.20`
}

const resolvePm2Parts = (
  startCommand: string | null,
  appName: string
): { pm2AppName: string; pm2Script: string; pm2Args: string | null } => {
  const safeName = appName.replace(/[^a-zA-Z0-9._-]/g, '-') || 'shelldeck-app'
  if (!startCommand || startCommand.trim().length === 0) {
    return { pm2AppName: safeName, pm2Script: 'dist/index.js', pm2Args: null }
  }
  const parts = startCommand.trim().split(/\s+/)
  if (parts[0] === 'node' && parts.length >= 2) {
    return {
      pm2AppName: safeName,
      pm2Script: parts[1],
      pm2Args: parts.length > 2 ? parts.slice(2).join(' ') : null
    }
  }
  return {
    pm2AppName: safeName,
    pm2Script: parts[0],
    pm2Args: parts.length > 1 ? parts.slice(1).join(' ') : null
  }
}

const buildRequiredSecrets = (provider: CiProvider, deployTarget: DeployTarget): RequiredCiSecret[] => {
  const fmt = (name: string): string => (provider === 'github' ? `\${{ secrets.${name} }}` : `$${name}`)

  if (deployTarget === 'shelldeck-webhook') {
    return [
      {
        name: 'SHELLDECK_WEBHOOK_URL',
        description: 'URL endpoint webhook của project trên ShellDeck (/api/v1/webhooks/github/<projectId>)',
        placeholder: fmt('SHELLDECK_WEBHOOK_URL')
      },
      {
        name: 'SHELLDECK_WEBHOOK_SECRET',
        description: 'Chuỗi bí mật dùng để ký HMAC-SHA256 khớp với Webhook Secret đã lưu trong Project',
        placeholder: fmt('SHELLDECK_WEBHOOK_SECRET')
      }
    ]
  }

  return [
    {
      name: 'SSH_HOST',
      description: 'Địa chỉ IP hoặc tên miền của máy chủ đích',
      placeholder: fmt('SSH_HOST')
    },
    {
      name: 'SSH_PORT',
      description: 'Cổng SSH trên máy chủ đích (ví dụ 22)',
      placeholder: fmt('SSH_PORT')
    },
    {
      name: 'SSH_USER',
      description: 'Tài khoản SSH dùng để triển khai trên máy chủ đích',
      placeholder: fmt('SSH_USER')
    },
    {
      name: 'SSH_PRIVATE_KEY',
      description: 'Private key SSH tương ứng với public key trong ~/.ssh/authorized_keys',
      placeholder: fmt('SSH_PRIVATE_KEY')
    },
    {
      name: 'SSH_KNOWN_HOSTS',
      description: 'Dòng ssh-keyscan của máy chủ đích để xác minh host key (khuyên dùng)',
      placeholder: fmt('SSH_KNOWN_HOSTS')
    }
  ]
}

const buildWebhookGuide = (
  provider: CiProvider,
  projectId: string | undefined,
  publicBaseUrl: string | undefined
): WebhookSetupGuide => {
  const base = (publicBaseUrl ?? 'https://shelldeck.example.com').replace(/\/+$/, '')
  const pid = projectId ?? '<PROJECT_ID>'
  const endpoint = `${base}/api/v1/webhooks/github/${pid}`
  const secretLocation =
    provider === 'github'
      ? 'GitHub Repository → Settings → Secrets and variables → Actions → New repository secret'
      : 'GitLab Project → Settings → CI/CD → Variables → Add variable (bật Masked & Protected)'

  return {
    webhookEndpointTemplate: endpoint,
    steps: [
      'Mở trang chi tiết Project trong ShellDeck → nhấn Sửa Project → đặt một chuỗi ngẫu nhiên vào ô Webhook Secret (tối thiểu 16 ký tự) và lưu lại.',
      `Truy cập ${secretLocation}.`,
      `Tạo biến SHELLDECK_WEBHOOK_URL với giá trị: ${endpoint}`,
      'Tạo biến SHELLDECK_WEBHOOK_SECRET với đúng chuỗi Webhook Secret vừa đặt ở Bước 1 (không cần đưa SSH private key lên GitHub/GitLab).',
      'Nhấn nút "Gửi thử Ping Webhook" ngay bên dưới để kiểm tra chữ ký HMAC-SHA256 trước khi push code.'
    ]
  }
}

export function renderGeneratorPreview(stack: EditableStackConfig, options: GeneratorOptions): GeneratorPreviewResult {
  const effectiveNode = options.nodeVersion?.trim() || stack.nodeVersion || '22'
  const nodeDockerTag = sanitizeDockerVersionTag(effectiveNode, '22')
  const phpDockerTag = sanitizeDockerVersionTag(stack.phpVersion, '8.3')
  const pythonDockerTag = sanitizeDockerVersionTag(stack.pythonVersion, '3.12')

  const isNodeEcosystem = stack.language === 'typescript' || stack.language === 'javascript'
  const isPhp = stack.language === 'php'
  const isPython = stack.language === 'python'
  const isSpaStatic = stack.framework === 'vite-react' || stack.framework === 'static'
  const isStaticOrUnknown = stack.language === 'static' || stack.language === 'unknown'

  const isPnpm = stack.packageManager === 'pnpm'
  const isYarn = stack.packageManager === 'yarn'

  const defaultInstallCmd = isNodeEcosystem
    ? isPnpm
      ? 'pnpm install --frozen-lockfile'
      : isYarn
        ? 'yarn install --frozen-lockfile'
        : 'npm ci'
    : isPhp
      ? 'composer install --no-interaction --prefer-dist --optimize-autoloader'
      : isPython
        ? 'pip install --no-cache-dir -r requirements.txt'
        : null

  const installCommand = stack.installCommand?.trim() || defaultInstallCmd
  const buildCommand = stack.buildCommand?.trim() || null
  const testCommand = stack.testCommand?.trim() || null
  const lintCommand = stack.lintCommand?.trim() || null
  const startCommand = stack.startCommand?.trim() || null

  const cleanDistDir = (stack.buildOutputDir?.trim() || 'dist').replace(/^\/+|\/+$/g, '') || 'dist'
  const appPort = stack.appPort > 0 ? stack.appPort : 8080
  const containerPort = isSpaStatic ? 80 : appPort
  const hostExposePort = isSpaStatic && options.includeNginx ? 8080 : containerPort

  const appName = options.appName?.trim() || stack.framework || 'shelldeck-app'
  const { pm2AppName, pm2Script, pm2Args } = resolvePm2Parts(startCommand, appName)

  const restartRemoteCmd =
    options.includeDockerCompose || stack.hasDockerCompose
      ? 'docker compose up -d --build'
      : isNodeEcosystem && !isSpaStatic
        ? `pm2 reload ${pm2AppName} --update-env || pm2 start ecosystem.config.cjs`
        : null

  const context = {
    stackLabel: FRAMEWORK_LABELS[stack.framework] ?? 'Application',
    branch: options.branch,
    domain: options.domain,
    deployPath: options.deployPath.replace(/\/+$/, ''),
    nodeVersion: effectiveNode,
    phpVersion: stack.phpVersion || '8.3',
    pythonVersion: stack.pythonVersion || '3.12',
    nodeDockerTag,
    phpDockerTag,
    pythonDockerTag,
    isNodeEcosystem,
    isPhp,
    isPython,
    isSpaStatic,
    isStaticOrUnknown,
    isPnpm,
    isYarn,
    hasNodeBuildInPhp: Boolean(isPhp && buildCommand && /(?:npm|pnpm|yarn)\b/.test(buildCommand)),
    enableCache: options.enableCache,
    nodeCacheMode: resolveNodeCacheMode(stack.packageManager),
    gitlabCachePath: resolveGitlabCachePath(stack.packageManager, stack.language),
    gitlabImage: resolveGitlabImage(stack.language, nodeDockerTag, phpDockerTag, pythonDockerTag),
    installCommand,
    buildCommand,
    testCommand,
    lintCommand,
    runTests: Boolean(options.enableTests && testCommand),
    runLint: Boolean(options.enableLint && lintCommand),
    isShelldeckWebhook: options.deployTarget === 'shelldeck-webhook',
    restartRemoteCmd,
    spaDistDir: cleanDistDir === '.' ? '' : cleanDistDir,
    appPort,
    containerPort,
    hostExposePort,
    includeNginx: options.includeNginx,
    dockerCmdJson: buildDockerCmdJson(startCommand, stack),
    pm2AppName,
    pm2Script,
    pm2Args
  }

  const files: RenderedGeneratorFile[] = []

  if (options.provider === 'github') {
    files.push({
      path: '.github/workflows/ci.yml',
      content: getCompiledTemplate('github-ci.yml.hbs')(context).trimEnd() + '\n',
      category: 'ci',
      description: 'GitHub Actions kiểm tra cài đặt, lint, test và build khi push / tạo PR'
    })
    files.push({
      path: '.github/workflows/deploy.yml',
      content: getCompiledTemplate('github-deploy.yml.hbs')(context).trimEnd() + '\n',
      category: 'cd',
      description:
        options.deployTarget === 'shelldeck-webhook'
          ? 'GitHub Actions gọi ngược webhook HMAC của ShellDeck khi nhánh chính xanh'
          : 'GitHub Actions tự động triển khai qua SSH khi nhánh chính xanh'
    })
  } else {
    files.push({
      path: '.gitlab-ci.yml',
      content: getCompiledTemplate('gitlab-ci.yml.hbs')(context).trimEnd() + '\n',
      category: 'ci',
      description: 'Pipeline GitLab CI gồm stage verify và deploy_production'
    })
  }

  if (options.includeDockerfile) {
    files.push({
      path: 'Dockerfile',
      content: getCompiledTemplate('Dockerfile.hbs')(context).trim() + '\n',
      category: 'docker',
      description: 'Dockerfile multi-stage tối ưu kích thước image production'
    })
  }

  if (options.includeDockerCompose) {
    files.push({
      path: 'docker-compose.yml',
      content: getCompiledTemplate('docker-compose.yml.hbs')(context).trimEnd() + '\n',
      category: 'docker',
      description: 'Docker Compose chạy dịch vụ ứng dụng kèm healthcheck và Nginx'
    })
  }

  if (options.includeNginx) {
    files.push({
      path: 'infra/nginx/app.conf',
      content: getCompiledTemplate('nginx.conf.hbs')(context).trimEnd() + '\n',
      category: 'infra',
      description: 'Cấu hình Nginx reverse proxy, chuyển hướng HTTP → HTTPS và security headers'
    })
  }

  if (options.includePm2 && isNodeEcosystem && !isSpaStatic) {
    files.push({
      path: 'ecosystem.config.cjs',
      content: getCompiledTemplate('ecosystem.config.js.hbs')(context).trimEnd() + '\n',
      category: 'process',
      description: 'Cấu hình quản lý tiến trình PM2 cho ứng dụng Node.js'
    })
  }

  const validation = validateGeneratedFiles(files)
  if (!validation.valid) {
    const summary = validation.issues.map((i) => `${i.path}: ${i.message}`).join('; ')
    throw new AppError(500, `Generated template failed validation: ${summary}`)
  }

  return {
    files,
    requiredSecrets: buildRequiredSecrets(options.provider, options.deployTarget),
    webhookGuide:
      options.deployTarget === 'shelldeck-webhook'
        ? buildWebhookGuide(options.provider, options.projectId, options.publicBaseUrl)
        : null
  }
}
