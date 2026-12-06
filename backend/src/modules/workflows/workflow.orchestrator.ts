import crypto from 'node:crypto'
import fs from 'node:fs'

import env from '@common/config/env'
import { AlertMetric, AlertOperator } from '@common/constants/alert.constant'
import { DeploymentStatus, DeploymentTrigger, ProjectPreset } from '@common/constants/deploy.constant'
import type { WorkflowStageKey } from '@common/constants/workflow.constant'
import { BadRequestError, ConflictError } from '@common/errors'
import { CryptoService } from '@common/services'
import { assertSafeHttpUrl } from '@common/utils/safe-http'
import { shellQuote } from '@common/utils/shell-quote'
import { execStream } from '@common/utils/ssh-exec-stream'

import AlertRuleRepository from '@modules/alerts/alert-rule.repository'
import { recordAudit } from '@modules/audit/audit.bus'
import DeployRunner from '@modules/deployments/deploy.runner'
import GitHubPrService from '@modules/generator/github-pr.service'
import { collectRemoteStackManifests } from '@modules/generator/remote-manifest-scanner'
import { detectStack, type DetectedStack } from '@modules/generator/stack-detector'
import { renderGeneratorPreview } from '@modules/generator/template.engine'
import HostRepository from '@modules/hosts/host.repository'
import SshService from '@modules/hosts/ssh.service'
import HttpMonitorRepository from '@modules/http-monitors/http-monitor.repository'
import HttpMonitorService from '@modules/http-monitors/http-monitor.service'
import NginxService from '@modules/nginx/nginx.service'
import NotificationChannelRepository from '@modules/notifications/notification-channel.repository'
import NotificationDispatcher from '@modules/notifications/notification.dispatcher'
import DeployKeyService from '@modules/projects/deploy-key.service'
import ProjectRepository from '@modules/projects/project.repository'
import ProvisionService from '@modules/provision/provision.service'
import SftpService from '@modules/sftp/sftp.service'

import type { AutomationWorkflowRun, WorkflowStageSnapshot } from '@entities/automation-workflow-run.entity'
import type { AutomationWorkflow } from '@entities/automation-workflow.entity'
import type { Host } from '@entities/host.entity'
import type { Project } from '@entities/project.entity'

import WorkflowRunRepository from './workflow-run.repository'
import WorkflowRepository from './workflow.repository'

const activeWorkflowIds = new Set<string>()

export const verifyZipFileHeader = async (localFilePath: string): Promise<void> => {
  const fh = await fs.promises.open(localFilePath, 'r')
  try {
    const buf = Buffer.alloc(4)
    const { bytesRead } = await fh.read(buf, 0, 4, 0)
    // Standard PKZIP header: 0x50 0x4b 0x03 0x04 ("PK\x03\x04") or empty archive "PK\x05\x06"
    const isZip =
      bytesRead === 4 &&
      buf[0] === 0x50 &&
      buf[1] === 0x4b &&
      ((buf[2] === 0x03 && buf[3] === 0x04) || (buf[2] === 0x05 && buf[3] === 0x06))
    if (!isZip) {
      throw new BadRequestError('Uploaded file must be a valid .zip archive')
    }
  } finally {
    await fh.close()
  }
}

export const buildInitialWorkflowStages = (): WorkflowStageSnapshot[] => [
  {
    key: 'source_prepare',
    title: 'Chuẩn bị nguồn code (Git / Gói ZIP)',
    status: 'pending',
    durationMs: null,
    summary: null
  },
  {
    key: 'provision_check',
    title: 'Kiểm tra & Khởi tạo môi trường Server',
    status: 'pending',
    durationMs: null,
    summary: null
  },
  {
    key: 'detect_stack',
    title: 'Nhận diện Stack & Đồng bộ cấu hình Project',
    status: 'pending',
    durationMs: null,
    summary: null
  },
  {
    key: 'generate_cicd',
    title: 'Tự sinh bộ CI/CD & Mở Pull Request',
    status: 'pending',
    durationMs: null,
    summary: null
  },
  {
    key: 'deploy_release',
    title: 'Build Production & Triển khai Release',
    status: 'pending',
    durationMs: null,
    summary: null
  },
  {
    key: 'configure_nginx',
    title: 'Cấu hình Nginx Reverse Proxy & SSL HTTPS',
    status: 'pending',
    durationMs: null,
    summary: null
  },
  {
    key: 'setup_monitoring',
    title: 'Thiết lập Giám sát Website, SSL & Luật Cảnh báo',
    status: 'pending',
    durationMs: null,
    summary: null
  },
  { key: 'notify_summary', title: 'Gửi báo cáo tổng kết đa kênh', status: 'pending', durationMs: null, summary: null }
]

export interface MappedProjectDeployConfig {
  preset: ProjectPreset
  installCommand: string
  buildCommand: string
  startCommand: string
  resolvedPort: number
}

export const buildIsolatedNodeStartCommand = (
  pm2Slug: string,
  resolvedPort: number,
  rawStart: string,
  cleanDeployPath = '/var/www/app'
): string => {
  const pm2Name = `shelldeck-${pm2Slug.slice(0, 24)}`
  const sharedPath = `${cleanDeployPath.replace(/\/+$/, '')}/shared`
  const isCompound = /^(?:if\s|cd\s)|[;&|]/.test(rawStart.trim())
  const innerCmd = isCompound ? `export PORT=${resolvedPort}; ${rawStart}` : `PORT=${resolvedPort} exec ${rawStart}`

  return [
    `C=${shellQuote(innerCmd)}; N=${shellQuote(pm2Name)}; P=${shellQuote(`${sharedPath}/app.pid`)}; L=${shellQuote(`${sharedPath}/app.log`)}`,
    `if command -v pm2 >/dev/null 2>&1; then PORT=${resolvedPort} pm2 reload "$N" --update-env || PORT=${resolvedPort} pm2 start sh --name "$N" -- -c "$C"; else`,
    `[ -f "$P" ] && { K=$(cat "$P"); [ -n "$K" ] && { pkill -P "$K" 2>/dev/null; kill "$K" 2>/dev/null; sleep 1; }; } || true`,
    `nohup sh -c "$C" >>"$L" 2>&1 </dev/null & echo $! >"$P"; sleep 1; fi`
  ].join('\n')
}

export const buildIsolatedComposeCommands = (
  stack: DetectedStack,
  pm2Slug: string,
  resolvedPort: number
): { buildCommand: string; startCommand: string } => {
  const composeFile = stack.composeFilePath || 'docker-compose.yml'
  const slashIdx = composeFile.lastIndexOf('/')
  const composeDir = slashIdx > 0 ? composeFile.slice(0, slashIdx) : '.'
  const isolatedCompose = composeDir === '.' ? '.shelldeck-compose.yml' : `${composeDir}/.shelldeck-compose.yml`
  const projectSlug = `shelldeck-${pm2Slug.slice(0, 32)}`

  const buildCommand = stack.buildImagesScript
    ? `IMAGE_TAG=latest bash ${shellQuote(stack.buildImagesScript)} latest`
    : `docker compose --env-file .env -f ${shellQuote(composeFile)} build`

  const startCommand = [
    `F=${shellQuote(composeFile)}; S=${shellQuote(isolatedCompose)}; P=${shellQuote(projectSlug)}; cp "$F" "$S"`,
    resolvedPort !== 80 ? `sed -i -e '/443:443/d' -e "s/['\\"]*80:80['\\"]*/\\"${resolvedPort}:80\\"/g" "$S"` : ':',
    `if grep -qE '^[[:space:]]+migrate:' "$S"; then IMAGE_TAG=latest docker compose -p "$P" --env-file .env -f "$S" --profile tools run --rm migrate || IMAGE_TAG=latest docker compose -p "$P" --env-file .env -f "$S" run --rm migrate; fi`,
    `IMAGE_TAG=latest docker compose -p "$P" --env-file .env -f "$S" up -d --remove-orphans`
  ].join('\n')

  return { buildCommand, startCommand }
}

const buildMonorepoHybridStartExpr = (rawStart: string, frontendDistDir: string): string => {
  const safeDist = frontendDistDir.replace(/[^A-Za-z0-9._/-]/g, '')
  const spaJs = `let f=require("fs"),d="${safeDist}";require("http").createServer((q,s)=>{let u=q.url.split("?")[0],x=d+"/"+(u=="/"?"index.html":u.slice(1));if(u=="/health")return s.end("ok");if(u.includes("..")||!f.existsSync(x)||f.statSync(x).isDirectory())x=d+"/index.html";f.createReadStream(x).on("error",()=>s.writeHead(404).end()).pipe(s)}).listen(+process.env.PORT||3000)`
  return `if [ -n "\${DATABASE_URL:-}" ] || [ ! -d "${safeDist}" ]; then exec ${rawStart}; else exec node -e '${spaJs}'; fi`
}

export const mapStackToProjectDeployConfig = (
  stack: DetectedStack,
  workflowName: string,
  portOverride: number | null,
  cleanDeployPath = '/var/www/app',
  hostHasDocker = true
): MappedProjectDeployConfig => {
  const pm2Slug =
    workflowName
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '-')
      .replace(/-+/g, '-') || 'app'
  const resolvedPort = portOverride ?? (stack.appPort > 0 ? stack.appPort : 3000)

  if (stack.hasDockerCompose && hostHasDocker) {
    const composeCmds = buildIsolatedComposeCommands(stack, pm2Slug, resolvedPort)
    return {
      preset: ProjectPreset.DOCKER_COMPOSE,
      installCommand: '',
      buildCommand: composeCmds.buildCommand,
      startCommand: composeCmds.startCommand,
      resolvedPort
    }
  }

  if (stack.framework === 'vite-react' || stack.framework === 'static') {
    return {
      preset: ProjectPreset.STATIC_NGINX,
      installCommand: stack.installCommand ?? '',
      buildCommand: stack.buildCommand ?? '',
      startCommand: 'echo "Static build ready in current/"',
      resolvedPort: 80
    }
  }

  if (stack.language === 'php') {
    return {
      preset: ProjectPreset.PHP_LARAVEL,
      installCommand: stack.installCommand ?? 'composer install --no-dev --no-interaction --optimize-autoloader',
      buildCommand: stack.buildCommand ?? 'php artisan config:cache && php artisan route:cache || true',
      startCommand: 'php artisan queue:restart || true',
      resolvedPort
    }
  }

  if (stack.framework === 'nextjs') {
    const startExec =
      stack.packageManager === 'pnpm' ? `pnpm start -p ${resolvedPort}` : `npx next start -p ${resolvedPort}`
    return {
      preset: ProjectPreset.NEXTJS,
      installCommand: stack.installCommand ?? 'npm ci',
      buildCommand: stack.buildCommand ?? 'npm run build',
      startCommand: buildIsolatedNodeStartCommand(pm2Slug, resolvedPort, startExec, cleanDeployPath),
      resolvedPort
    }
  }

  const rawStart = stack.startCommand ?? 'node dist/index.js'
  const effectiveNodeStart =
    stack.isMonorepo && stack.frontendDistDir ? buildMonorepoHybridStartExpr(rawStart, stack.frontendDistDir) : rawStart

  return {
    preset: ProjectPreset.NODE_PM2,
    installCommand:
      stack.installCommand ?? (stack.language === 'python' ? 'pip install -r requirements.txt' : 'npm install'),
    buildCommand: stack.buildCommand ?? '',
    startCommand:
      stack.language === 'typescript' || stack.language === 'javascript'
        ? buildIsolatedNodeStartCommand(pm2Slug, resolvedPort, effectiveNodeStart, cleanDeployPath)
        : rawStart,
    resolvedPort
  }
}

export const buildNginxSiteForWorkflow = (
  domain: string,
  deployPath: string,
  stack: DetectedStack,
  resolvedPort: number,
  frontendDeployPath?: string | null
): string => {
  const cleanDeploy = deployPath.replace(/\/+$/, '')
  const cleanFe = frontendDeployPath?.trim() ? frontendDeployPath.trim().replace(/\/+$/, '') : null
  const isSpa = stack.framework === 'vite-react' || stack.framework === 'static'
  const distSub = (stack.buildOutputDir || 'dist').replace(/^\/+|\/+$/g, '')
  const staticRoot = cleanFe
    ? `${cleanFe}/current`
    : distSub === '.' || distSub === ''
      ? `${cleanDeploy}/current`
      : `${cleanDeploy}/current/${distSub}`

  if (isSpa) {
    return [
      'server {',
      '    listen 80;',
      '    listen [::]:80;',
      `    server_name ${domain};`,
      `    root ${staticRoot};`,
      '    index index.html;',
      '',
      '    location / {',
      '        try_files $uri $uri/ /index.html;',
      '    }',
      '}',
      ''
    ].join('\n')
  }

  if (cleanFe) {
    return [
      'server {',
      '    listen 80;',
      '    listen [::]:80;',
      `    server_name ${domain};`,
      `    root ${staticRoot};`,
      '    index index.html;',
      '    client_max_body_size 25m;',
      '',
      '    location /api/ {',
      `        proxy_pass http://127.0.0.1:${resolvedPort};`,
      '        proxy_http_version 1.1;',
      '        proxy_set_header Host $host;',
      '        proxy_set_header X-Real-IP $remote_addr;',
      '        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;',
      '        proxy_set_header X-Forwarded-Proto $scheme;',
      '    }',
      '',
      '    location /socket.io/ {',
      `        proxy_pass http://127.0.0.1:${resolvedPort};`,
      '        proxy_http_version 1.1;',
      '        proxy_set_header Upgrade $http_upgrade;',
      '        proxy_set_header Connection "upgrade";',
      '        proxy_set_header Host $host;',
      '    }',
      '',
      '    location /ws/ {',
      `        proxy_pass http://127.0.0.1:${resolvedPort};`,
      '        proxy_http_version 1.1;',
      '        proxy_set_header Upgrade $http_upgrade;',
      '        proxy_set_header Connection "upgrade";',
      '        proxy_set_header Host $host;',
      '    }',
      '',
      '    location = /health {',
      `        proxy_pass http://127.0.0.1:${resolvedPort};`,
      '    }',
      '',
      '    location / {',
      '        try_files $uri $uri/ /index.html;',
      '    }',
      '}',
      ''
    ].join('\n')
  }

  return [
    'server {',
    '    listen 80;',
    '    listen [::]:80;',
    `    server_name ${domain};`,
    '    client_max_body_size 25m;',
    '',
    '    location / {',
    `        proxy_pass http://127.0.0.1:${resolvedPort};`,
    '        proxy_http_version 1.1;',
    '        proxy_set_header Host $host;',
    '        proxy_set_header X-Real-IP $remote_addr;',
    '        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;',
    '        proxy_set_header X-Forwarded-Proto $scheme;',
    '        proxy_set_header Upgrade $http_upgrade;',
    '        proxy_set_header Connection "upgrade";',
    '    }',
    '}',
    ''
  ].join('\n')
}

class WorkflowOrchestrator {
  static isRunning(workflowId: string): boolean {
    return activeWorkflowIds.has(workflowId)
  }

  static resetForTests(): void {
    activeWorkflowIds.clear()
  }

  static async startRun(
    actor: { id: string; email: string },
    workflow: AutomationWorkflow,
    options: {
      triggeredBy: 'manual' | 'upload' | 'rerun'
      uploadedZipLocalPath?: string
      publicBaseUrl?: string
      ipAddress?: string
    }
  ): Promise<{ run: AutomationWorkflowRun; completion: Promise<AutomationWorkflowRun> }> {
    if (activeWorkflowIds.has(workflow.id)) {
      if (options.uploadedZipLocalPath) {
        await fs.promises.unlink(options.uploadedZipLocalPath).catch(() => {})
      }
      throw new ConflictError('This workflow already has an active run in progress')
    }

    const host = await HostRepository.findByIdAndUserId(workflow.hostId, actor.id)
    if (!host || !host.hostKeyFingerprint) {
      if (options.uploadedZipLocalPath) {
        await fs.promises.unlink(options.uploadedZipLocalPath).catch(() => {})
      }
      throw new BadRequestError('Target host not found or SSH host key not verified yet')
    }

    if (options.uploadedZipLocalPath) {
      try {
        await verifyZipFileHeader(options.uploadedZipLocalPath)
      } catch (err) {
        await fs.promises.unlink(options.uploadedZipLocalPath).catch(() => {})
        throw err
      }
    } else if (workflow.sourceType === 'upload' && !workflow.hasUploadedArchive) {
      throw new BadRequestError('Upload a project .zip bundle first to run an upload-based workflow')
    }

    const now = new Date()
    const steps = buildInitialWorkflowStages()

    const run = await WorkflowRunRepository.create({
      workflowId: workflow.id,
      userId: actor.id,
      deploymentId: null,
      status: 'running',
      triggeredBy: options.triggeredBy,
      detectedStack: null,
      generatedCicd: null,
      prUrl: null,
      steps,
      startedAt: now,
      finishedAt: null
    })

    await WorkflowRepository.update(workflow.id, actor.id, {
      lastRunStatus: 'running',
      lastRunAt: now
    })

    activeWorkflowIds.add(workflow.id)

    const completion = this.executePipeline(actor, workflow, host, run, steps, options).finally(() => {
      activeWorkflowIds.delete(workflow.id)
    })

    return { run, completion }
  }

  private static async executePipeline(
    actor: { id: string; email: string },
    workflow: AutomationWorkflow,
    host: Host,
    run: AutomationWorkflowRun,
    steps: WorkflowStageSnapshot[],
    options: {
      uploadedZipLocalPath?: string
      publicBaseUrl?: string
      ipAddress?: string
    }
  ): Promise<AutomationWorkflowRun> {
    const cleanDeployPath = workflow.deployPath.replace(/\/+$/, '')
    const cleanFrontendPath = workflow.frontendDeployPath?.trim()
      ? workflow.frontendDeployPath.trim().replace(/\/+$/, '')
      : null
    let detectedStack: DetectedStack | null = null
    let syncedProject: Project | null = null
    let failedStageTitle: string | null = null
    let failureReason: string | null = null

    const updateStage = async (
      key: WorkflowStageKey,
      patch: Partial<WorkflowStageSnapshot>,
      extraRunFields?: Partial<AutomationWorkflowRun>
    ) => {
      const target = steps.find((s) => s.key === key)
      if (target) Object.assign(target, patch)
      await WorkflowRunRepository.update(run.id, {
        steps: [...steps],
        ...(extraRunFields ?? {})
      })
    }

    const runStage = async <T>(
      key: WorkflowStageKey,
      enabled: boolean,
      skipSummary: string,
      fn: () => Promise<{ result: T; summary: string; extraRunFields?: Partial<AutomationWorkflowRun> }>
    ): Promise<T | null> => {
      if (!enabled) {
        await updateStage(key, { status: 'skipped', durationMs: 0, summary: skipSummary })
        return null
      }
      const start = Date.now()
      await updateStage(key, { status: 'running', summary: 'Đang thực thi...' })
      try {
        const { result, summary, extraRunFields } = await fn()
        await updateStage(key, { status: 'success', durationMs: Date.now() - start, summary }, extraRunFields)
        return result
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Stage execution failed'
        const stageObj = steps.find((s) => s.key === key)
        failedStageTitle = stageObj?.title ?? key
        failureReason = msg
        await updateStage(key, {
          status: 'failed',
          durationMs: Date.now() - start,
          summary: null,
          error: msg
        })
        throw err
      }
    }

    try {
      // ─── Stage 1: Prepare Source (Git clone/fetch OR Uploaded ZIP extract -> local git repo) ──
      const sourceInspectDir = await runStage('source_prepare', true, '', async () => {
        // Multi-project VPS Directory Guard: refuse to touch any non-empty folder (BE or FE) not managed by ShellDeck
        const buildGuardSnippet = (targetDir: string, tag: string, isFrontend: boolean) =>
          [
            `if [ -d ${shellQuote(targetDir)} ]; then`,
            `  ENTRIES=$(ls -A ${shellQuote(targetDir)} 2>/dev/null | wc -l | tr -d ' ')`,
            `  if [ "$ENTRIES" != "0" ] && [ ! -f ${shellQuote(`${targetDir}/.shelldeck-managed`)} ] && [ ! -d ${shellQuote(`${targetDir}/releases`)} ] && [ ! -d ${shellQuote(`${targetDir}/source-repo`)} ] && [ ! -d ${shellQuote(`${targetDir}/repo`)} ]; then`,
            `    echo "${tag}"`,
            `    exit 43`,
            `  fi`,
            `fi`,
            `mkdir -p -- ${shellQuote(targetDir)} 2>/dev/null || (sudo -n mkdir -p -- ${shellQuote(targetDir)} && sudo -n chown "$(id -u):$(id -g)" -- ${shellQuote(targetDir)})`,
            `touch ${shellQuote(`${targetDir}/.shelldeck-managed`)}`,
            isFrontend
              ? `chmod 755 ${shellQuote(targetDir)} 2>/dev/null || true; command -v chcon >/dev/null 2>&1 && chcon -Rt httpd_sys_content_t ${shellQuote(targetDir)} 2>/dev/null || true`
              : ':'
          ].join('\n')

        const dirGuardScript = [
          buildGuardSnippet(cleanDeployPath, '__UNMANAGED_BE_DIR__', false),
          cleanFrontendPath ? buildGuardSnippet(cleanFrontendPath, '__UNMANAGED_FE_DIR__', true) : ':'
        ].join('\n')

        const guardClient = await SshService.connect(host)
        try {
          const guardRes = await execStream(guardClient, dirGuardScript, { timeoutMs: 15_000 })
          if (guardRes.stdout.includes('__UNMANAGED_FE_DIR__')) {
            throw new BadRequestError(
              `Thư mục Frontend ${cleanFrontendPath} trên VPS đã chứa dữ liệu của dự án khác. Để bảo vệ dự án cũ, vui lòng chọn thư mục mới riêng biệt.`
            )
          }
          if (guardRes.exitCode === 43 || guardRes.stdout.includes('__UNMANAGED_BE_DIR__')) {
            throw new BadRequestError(
              `Thư mục ${cleanDeployPath} trên VPS đã chứa dữ liệu của dự án khác. Để bảo vệ dự án cũ, vui lòng chọn một thư mục mới riêng biệt (ví dụ ${cleanDeployPath}-shelldeck).`
            )
          }
          if (guardRes.exitCode !== 0) {
            throw new BadRequestError(
              `Không thể khởi tạo thư mục triển khai: ${(guardRes.stderr || guardRes.stdout).trim().slice(0, 200)}`
            )
          }
        } finally {
          guardClient.removeAllListeners()
          guardClient.on('error', () => {})
          guardClient.end()
        }

        if (workflow.sourceType === 'upload') {
          const sourceRepoDir = `${cleanDeployPath}/source-repo`
          if (options.uploadedZipLocalPath) {
            const stagingDir = `${cleanDeployPath}/.shelldeck-staging`
            const remoteZip = `${stagingDir}/bundle.zip`
            const extractTmp = `${stagingDir}/extracted`

            const client = await SshService.connect(host)
            try {
              await execStream(client, `mkdir -p -- ${shellQuote(stagingDir)}`, { timeoutMs: 15_000 })
            } finally {
              client.removeAllListeners()
              client.on('error', () => {})
              client.end()
            }

            // SftpService.upload always unlinks options.uploadedZipLocalPath in its finally block.
            await SftpService.upload(host, options.uploadedZipLocalPath, remoteZip)

            const extractScript = [
              'set -e',
              `rm -rf -- ${shellQuote(extractTmp)} && mkdir -p -- ${shellQuote(extractTmp)}`,
              `if command -v python3 >/dev/null 2>&1; then`,
              `  python3 -c 'import os, sys, zipfile; zf = zipfile.ZipFile(sys.argv[1]); out = os.path.realpath(sys.argv[2]); [sys.exit("Unsafe path in zip") for m in zf.namelist() if not os.path.realpath(os.path.join(out, m)).startswith(out + os.sep) and os.path.realpath(os.path.join(out, m)) != out]; zf.extractall(out)' ${shellQuote(remoteZip)} ${shellQuote(extractTmp)}`,
              `else`,
              `  unzip -qo ${shellQuote(remoteZip)} -d ${shellQuote(extractTmp)}`,
              `fi`,
              `rm -f -- ${shellQuote(remoteZip)}`,
              // Unwrap single top-level directory inside archive if present
              `SRC_ROOT=${shellQuote(extractTmp)}`,
              `COUNT=$(ls -A "$SRC_ROOT" | wc -l | tr -d ' ')`,
              `FIRST=$(ls -A "$SRC_ROOT" | head -n 1)`,
              `if [ "$COUNT" = "1" ] && [ -d "$SRC_ROOT/$FIRST" ]; then SRC_ROOT="$SRC_ROOT/$FIRST"; fi`,
              `mkdir -p -- ${shellQuote(sourceRepoDir)}`,
              // Preserve existing .git history if already initialized so rollback works across multiple ZIP uploads!
              `find ${shellQuote(sourceRepoDir)} -mindepth 1 -maxdepth 1 ! -name '.git' -exec rm -rf -- {} +`,
              `rm -rf -- "$SRC_ROOT/.git"`,
              `cp -a "$SRC_ROOT"/. ${shellQuote(sourceRepoDir)}/`,
              `rm -rf -- ${shellQuote(extractTmp)}`,
              `cd ${shellQuote(sourceRepoDir)}`,
              `if [ ! -d .git ]; then git init -b main >/dev/null 2>&1 || (git init >/dev/null 2>&1 && git checkout -b main >/dev/null 2>&1); fi`,
              `git config user.email "workflow@shelldeck.local"`,
              `git config user.name "ShellDeck Automation"`,
              `git add -A`,
              `git commit --allow-empty -m "Workflow uploaded source bundle" >/dev/null 2>&1`
            ].join('\n')

            const sshClient = await SshService.connect(host)
            try {
              const res = await execStream(sshClient, extractScript, { timeoutMs: 90_000 })
              if (res.exitCode !== 0) {
                throw new BadRequestError(
                  `Failed to unpack uploaded .zip on server: ${(res.stderr || res.stdout).trim().slice(0, 300)}`
                )
              }
            } finally {
              sshClient.removeAllListeners()
              sshClient.on('error', () => {})
              sshClient.end()
            }

            await WorkflowRepository.update(workflow.id, actor.id, { hasUploadedArchive: true })
            workflow.hasUploadedArchive = true

            return {
              result: sourceRepoDir,
              summary: `Đã tải gói ZIP lên máy chủ, giải nén an toàn và tạo commit tại ${sourceRepoDir}`
            }
          }

          return {
            result: sourceRepoDir,
            summary: `Sử dụng kho mã nguồn đã tải lên tại ${sourceRepoDir}`
          }
        }

        // Git mode: clone/fetch shallow copy to inspect stack before running DeployRunner
        const repoCacheDir = `${cleanDeployPath}/repo`
        const keyPath = `${cleanDeployPath}/.shelldeck_deploy_key`
        const gitEnv = `GIT_TERMINAL_PROMPT=0 GIT_SSH_COMMAND="ssh -o BatchMode=yes -o StrictHostKeyChecking=accept-new${workflow.projectId ? ` -i ${keyPath}` : ''}"`

        const prepCmd = [
          'set -e',
          `mkdir -p -- ${shellQuote(cleanDeployPath)}`,
          `if [ -d ${shellQuote(`${repoCacheDir}/.git`)} ]; then`,
          `  cd ${shellQuote(repoCacheDir)} && ${gitEnv} git remote set-url origin ${shellQuote(workflow.repoUrl!)} && ${gitEnv} git fetch --depth 1 origin ${shellQuote(workflow.branch)}`,
          `  git checkout -f FETCH_HEAD 2>/dev/null || git checkout -f ${shellQuote(workflow.branch)}`,
          `else`,
          `  rm -rf -- ${shellQuote(repoCacheDir)} && ${gitEnv} git clone --depth 1 --branch ${shellQuote(workflow.branch)} -- ${shellQuote(workflow.repoUrl!)} ${shellQuote(repoCacheDir)}`,
          `fi`
        ].join('\n')

        const client = await SshService.connect(host)
        try {
          const res = await execStream(client, prepCmd, { timeoutMs: 120_000 })
          if (res.exitCode !== 0) {
            throw new BadRequestError(
              `Unable to clone ${workflow.repoUrl} (${workflow.branch}): ${(res.stderr || res.stdout).trim().slice(0, 300)}`
            )
          }
        } finally {
          client.removeAllListeners()
          client.on('error', () => {})
          client.end()
        }

        return {
          result: repoCacheDir,
          summary: `Đã đồng bộ nhánh ${workflow.branch} từ ${workflow.repoUrl}`
        }
      })

      // ─── Stage 2: Optional Server Provisioning ─────────────────────────────
      await runStage(
        'provision_check',
        workflow.enableProvision,
        'Bỏ qua (sử dụng môi trường sẵn có trên Host)',
        async () => {
          const provRes = await ProvisionService.run(actor, host.id, {
            installBaseTools: true,
            installDocker: true,
            installNginx: workflow.enableNginxProxy,
            configureFirewall: false,
            dryRun: false,
            confirmed: true
          })
          if (!provRes.ok) {
            throw new BadRequestError('Server provisioning reported a failed step')
          }
          return {
            result: provRes,
            summary: `Môi trường ${provRes.preflight.osPrettyName} đã sẵn sàng`
          }
        }
      )

      // ─── Stage 3: Detect Stack via SFTP & Sync Project Entity ──────────────
      await runStage('detect_stack', true, '', async () => {
        let entryNames: string[] = []
        let contents: Record<string, string> = {}

        if (workflow.enableStackDetection && sourceInspectDir) {
          try {
            const collected = await collectRemoteStackManifests(host, sourceInspectDir)
            entryNames = collected.files
            contents = collected.contents
          } catch {
            // Fallback to generic stack if directory listing fails
          }
        }

        detectedStack = detectStack({ files: entryNames, contents })
        let existingProject = workflow.projectId
          ? await ProjectRepository.findByIdAndUserId(workflow.projectId, actor.id)
          : null

        if (!existingProject) {
          // Check if a project with the workflow name already exists for this user
          const byName = await ProjectRepository.findByUserIdAndName(actor.id, workflow.name)
          existingProject = byName
        }

        // Multi-project VPS Port & Docker Daemon Check
        let effectivePortOverride = workflow.appPort
        let hostHasDocker = true
        const prelimMapped = mapStackToProjectDeployConfig(
          detectedStack,
          workflow.name,
          effectivePortOverride,
          cleanDeployPath,
          true
        )

        if (!existingProject && prelimMapped.preset !== ProjectPreset.STATIC_NGINX) {
          const desiredPort = prelimMapped.resolvedPort
          const explicitMode = workflow.appPort !== null && workflow.appPort !== undefined ? '1' : '0'
          const portCheckScript = [
            'if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1 && docker compose version 2>/dev/null | grep -qi "Docker Compose version"; then echo "__HAS_DOCKER__:1"; else echo "__HAS_DOCKER__:0"; fi',
            'is_listening() {',
            '  HEX=$(printf "%04X" "$1")',
            '  awk -v p=":${HEX}$" \'$4 == "0A" && toupper($2) ~ p { f=1; exit } END { exit !f }\' /proc/net/tcp /proc/net/tcp6 2>/dev/null',
            '}',
            `DESIRED=${desiredPort}`,
            `EXPLICIT=${explicitMode}`,
            'if is_listening "$DESIRED"; then',
            '  if [ "$EXPLICIT" = "1" ]; then',
            '    echo "__PORT_CONFLICT__:$DESIRED"',
            '    exit 44',
            '  fi',
            '  CAND=3100',
            '  while [ "$CAND" -le 3199 ]; do',
            '    if ! is_listening "$CAND"; then',
            '      echo "__RESOLVED_PORT__:$CAND"',
            '      exit 0',
            '    fi',
            '    CAND=$((CAND + 1))',
            '  done',
            'fi',
            'echo "__RESOLVED_PORT__:$DESIRED"'
          ].join('\n')

          const portClient = await SshService.connect(host)
          try {
            const portRes = await execStream(portClient, portCheckScript, { timeoutMs: 10_000 })
            if (portRes.stdout.includes('__HAS_DOCKER__:0')) {
              hostHasDocker = false
            }
            if (portRes.exitCode === 44 || portRes.stdout.includes('__PORT_CONFLICT__:')) {
              throw new BadRequestError(
                `Cổng ${desiredPort} đang được một dự án cũ sử dụng trên VPS. Hãy chọn cổng khác hoặc để trống ô Cổng để ShellDeck tự cấp cổng trống an toàn.`
              )
            }
            const resolvedMatch = /__RESOLVED_PORT__:(\d+)/.exec(portRes.stdout)
            if (resolvedMatch) {
              effectivePortOverride = Number(resolvedMatch[1])
            }
          } finally {
            portClient.removeAllListeners()
            portClient.on('error', () => {})
            portClient.end()
          }
        } else if (detectedStack.hasDockerCompose) {
          const dockerClient = await SshService.connect(host)
          try {
            const dRes = await execStream(
              dockerClient,
              'if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1 && docker compose version 2>/dev/null | grep -qi "Docker Compose version"; then echo "__HAS_DOCKER__:1"; else echo "__HAS_DOCKER__:0"; fi',
              { timeoutMs: 10_000 }
            )
            if (dRes.stdout.includes('__HAS_DOCKER__:0')) {
              hostHasDocker = false
            }
          } finally {
            dockerClient.removeAllListeners()
            dockerClient.on('error', () => {})
            dockerClient.end()
          }
        }

        const mapped = mapStackToProjectDeployConfig(
          detectedStack,
          workflow.name,
          effectivePortOverride,
          cleanDeployPath,
          hostHasDocker
        )

        const effectiveRepoUrl =
          workflow.sourceType === 'upload' ? `file://${cleanDeployPath}/source-repo` : workflow.repoUrl!

        const healthUrl =
          workflow.domain && workflow.enableNginxProxy
            ? `${workflow.enableSslCertbot ? 'https' : 'http'}://${workflow.domain}`
            : null

        let safeHealthUrl: string | null = null
        if (healthUrl) {
          try {
            await assertSafeHttpUrl(healthUrl)
            safeHealthUrl = healthUrl
          } catch {
            safeHealthUrl = null
          }
        }

        if (!existingProject) {
          const generatedWebhookSecret = CryptoService.encrypt(crypto.randomBytes(24).toString('hex'))
          syncedProject = await ProjectRepository.create({
            name: workflow.name,
            hostId: host.id,
            repoUrl: effectiveRepoUrl,
            branch: workflow.sourceType === 'upload' ? 'main' : workflow.branch,
            deployPath: cleanDeployPath,
            preset: mapped.preset,
            installCommand: mapped.installCommand,
            buildCommand: mapped.buildCommand,
            startCommand: mapped.startCommand,
            healthCheckUrl: safeHealthUrl,
            healthCheckRetries: 5,
            autoRollback: true,
            keepReleases: 5,
            webhookSecret: generatedWebhookSecret,
            encryptedEnv: workflow.encryptedEnv,
            deployKeyPublic: null,
            currentRelease: null,
            userId: actor.id
          })

          // If SSH git@ URL is used, pre-generate host-resident ed25519 deploy key
          if (workflow.sourceType === 'git' && effectiveRepoUrl.startsWith('git@')) {
            try {
              const pubKey = await DeployKeyService.generateOnHost(syncedProject, host)
              await ProjectRepository.update(syncedProject.id, actor.id, { deployKeyPublic: pubKey })
            } catch {
              // Non-fatal if already present
            }
          }
        } else {
          await ProjectRepository.update(existingProject.id, actor.id, {
            hostId: host.id,
            repoUrl: effectiveRepoUrl,
            branch: workflow.sourceType === 'upload' ? 'main' : workflow.branch,
            deployPath: cleanDeployPath,
            preset: mapped.preset,
            installCommand: mapped.installCommand,
            buildCommand: mapped.buildCommand,
            startCommand: mapped.startCommand,
            encryptedEnv: workflow.encryptedEnv ?? existingProject.encryptedEnv
          })
          syncedProject = (await ProjectRepository.findByIdAndUserId(existingProject.id, actor.id)) ?? existingProject
        }

        detectedStack.appPort = mapped.resolvedPort
        workflow.projectId = syncedProject.id
        workflow.appPort = mapped.resolvedPort

        await WorkflowRepository.update(workflow.id, actor.id, {
          projectId: syncedProject.id,
          appPort: mapped.resolvedPort
        })

        return {
          result: detectedStack,
          summary: `Nhận diện: ${detectedStack.framework} (${detectedStack.language}, ${detectedStack.packageManager}) → Preset ${mapped.preset} (cổng ${mapped.resolvedPort})`,
          extraRunFields: {
            detectedStack: detectedStack as unknown as Record<string, unknown>
          }
        }
      })

      // ─── Stage 4: Generate Production CI/CD Bundle (+ Optional GitHub PR) ──
      await runStage(
        'generate_cicd',
        workflow.enableCicdGenerator && Boolean(detectedStack && syncedProject),
        'Bỏ qua sinh mẫu CI/CD',
        async () => {
          const preview = renderGeneratorPreview(detectedStack!, {
            provider: 'github',
            deployTarget: 'shelldeck-webhook',
            branch: workflow.branch,
            enableCache: true,
            enableTests: true,
            enableLint: true,
            includeDockerfile: true,
            includeDockerCompose: true,
            includeNginx: true,
            includePm2: true,
            domain: workflow.domain || 'example.com',
            deployPath: cleanDeployPath,
            appName: workflow.name,
            projectId: syncedProject!.id,
            publicBaseUrl: options.publicBaseUrl || env.CLIENT_URL
          })

          let openedPrUrl: string | null = null
          if (workflow.openGithubPr && workflow.sourceType === 'git' && workflow.repoUrl) {
            const ghStatus = await GitHubPrService.getStatus(actor.id)
            if (ghStatus.connected) {
              try {
                const fileList = preview.files.map((f) => ({ path: f.path, content: f.content }))
                const conflicts = await GitHubPrService.checkConflicts(actor.id, {
                  repo: workflow.repoUrl,
                  baseBranch: workflow.branch,
                  files: fileList
                })
                // Never overwrite existing files automatically — skip conflicting paths safely
                const skipPaths = conflicts.conflicts.map((c) => c.path)
                if (skipPaths.length < fileList.length) {
                  const pr = await GitHubPrService.createPullRequest(actor.id, {
                    repo: workflow.repoUrl,
                    baseBranch: workflow.branch,
                    branchName: 'shelldeck/ci-setup',
                    title: `ci: configure automated CI/CD for ${workflow.name}`,
                    body: 'Generated automatically by ShellDeck Workflow Automation.',
                    files: fileList,
                    overwritePaths: [],
                    skipPaths
                  })
                  openedPrUrl = pr.prUrl
                }
              } catch {
                // Keep generated CI/CD files available for ZIP download even if PR creation is skipped
              }
            }
          }

          return {
            result: preview,
            summary: openedPrUrl
              ? `Đã sinh ${preview.files.length} file CI/CD và mở Pull Request trên GitHub`
              : `Đã sinh ${preview.files.length} file CI/CD chuẩn (sẵn sàng tải ZIP hoặc gắn Webhook)`,
            extraRunFields: {
              generatedCicd: preview as unknown as Record<string, unknown>,
              prUrl: openedPrUrl
            }
          }
        }
      )

      // ─── Stage 5: Production Build & Atomic Release Deploy ─────────────────
      await runStage(
        'deploy_release',
        workflow.enableDeploy && Boolean(syncedProject),
        'Bỏ qua bước Deploy code',
        async () => {
          const { deployment, completion } = await DeployRunner.startDeployment(
            syncedProject!,
            host,
            DeploymentTrigger.MANUAL
          )
          // Persist deploymentId immediately so frontend can stream live SSH deploy logs!
          await WorkflowRunRepository.update(run.id, { deploymentId: deployment.id })

          const finished = await completion
          if (finished.status !== DeploymentStatus.SUCCESS) {
            throw new BadRequestError(`Deploy pipeline finished with status "${finished.status}"`)
          }

          let feSyncedNote = ''
          if (cleanFrontendPath && finished.releaseName) {
            const feCandidates = [
              detectedStack?.frontendDistDir,
              'apps/web/dist',
              'frontend/dist',
              'client/dist',
              'web/dist',
              'dist',
              'build',
              'out'
            ].filter((v): v is string => Boolean(v && v.trim()))

            const feRelDir = `${cleanFrontendPath}/releases/${finished.releaseName}`
            const feCurrentLink = `${cleanFrontendPath}/current`
            const syncFeScript = [
              'set -e',
              `BE_CUR=${shellQuote(`${cleanDeployPath}/current`)}`,
              'SRC_DIST=""',
              ...feCandidates.map(
                (c) =>
                  `if [ -z "$SRC_DIST" ] && [ -f "$BE_CUR/${c.replace(/^\/+|\/+$/g, '')}/index.html" ]; then SRC_DIST="$BE_CUR/${c.replace(/^\/+|\/+$/g, '')}"; fi`
              ),
              'if [ -n "$SRC_DIST" ]; then',
              `  mkdir -p -- ${shellQuote(feRelDir)}`,
              `  cp -a "$SRC_DIST"/. ${shellQuote(feRelDir)}/`,
              `  chmod -R a+rX ${shellQuote(cleanFrontendPath)} 2>/dev/null || true`,
              `  ln -sfn -- ${shellQuote(feRelDir)} ${shellQuote(feCurrentLink)}`,
              `  command -v chcon >/dev/null 2>&1 && chcon -Rt httpd_sys_content_t ${shellQuote(cleanFrontendPath)} 2>/dev/null || true`,
              `  cd ${shellQuote(`${cleanFrontendPath}/releases`)} && ls -1dt [0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9] 2>/dev/null | tail -n +6 | xargs -r rm -rf --`,
              '  echo "__FE_SYNCED__:1"',
              'else',
              '  echo "__FE_SYNCED__:0"',
              'fi'
            ].join('\n')

            const feClient = await SshService.connect(host)
            try {
              const feRes = await execStream(feClient, syncFeScript, { timeoutMs: 45_000 })
              if (feRes.stdout.includes('__FE_SYNCED__:1')) {
                feSyncedNote = ` + đồng bộ FE sang ${cleanFrontendPath}/current`
              }
            } finally {
              feClient.removeAllListeners()
              feClient.on('error', () => {})
              feClient.end()
            }
          }

          return {
            result: finished,
            summary: `Đã build & phát hành thành công bản release ${finished.releaseName ?? ''} (${finished.commitSha?.slice(0, 7) ?? 'HEAD'})${feSyncedNote}`,
            extraRunFields: { deploymentId: finished.id }
          }
        }
      )

      // ─── Stage 6: Nginx Reverse Proxy + Optional Let's Encrypt SSL ─────────
      await runStage(
        'configure_nginx',
        Boolean(workflow.enableNginxProxy && workflow.domain && detectedStack),
        workflow.domain ? 'Bỏ qua cấu hình Nginx' : 'Chưa khai báo tên miền (bỏ qua Nginx/SSL)',
        async () => {
          const mapped = mapStackToProjectDeployConfig(detectedStack!, workflow.name, workflow.appPort, cleanDeployPath)
          const safeFileSlug = `${workflow.domain!.replace(/[^a-zA-Z0-9._-]/g, '_')}.conf`
          const nginxContent = buildNginxSiteForWorkflow(
            workflow.domain!,
            cleanDeployPath,
            detectedStack!,
            mapped.resolvedPort,
            cleanFrontendPath
          )

          const applyRes = await NginxService.applyConfig(actor, host.id, 'conf.d', safeFileSlug, {
            content: nginxContent,
            enableSite: true
          })

          if (!applyRes.applied) {
            throw new BadRequestError(`nginx -t rejected generated config (auto-restored): ${applyRes.testOutput}`)
          }

          let sslNote = 'HTTP reverse proxy hoạt động'
          if (workflow.enableSslCertbot && workflow.certbotEmail) {
            const certRes = await NginxService.issueCertificate(actor, host.id, {
              domains: [workflow.domain!],
              email: workflow.certbotEmail,
              mode: 'nginx',
              webrootPath: '/var/www/certbot',
              dryRun: false
            })
            sslNote = certRes.ok ? "đã cấp HTTPS Let's Encrypt" : 'chưa cấp được SSL (kiểm tra DNS trỏ về IP server)'
          }

          return {
            result: applyRes,
            summary: `Đã áp dụng /etc/nginx/conf.d/${safeFileSlug} (${sslNote})`
          }
        }
      )

      // ─── Stage 7: Automated Website/SSL Monitor + Host Alert Rules ─────────
      await runStage('setup_monitoring', workflow.enableMonitoring, 'Bỏ qua thiết lập giám sát tự động', async () => {
        const createdItems: string[] = []

        // 1. Ensure baseline Host resource alert rules (CPU, RAM, Disk, Host Down) exist
        const [existingRules] = await AlertRuleRepository.findAllByUserId(actor.id, {
          limit: 100,
          offset: 0,
          hostId: host.id
        })
        const coveredMetrics = new Set(existingRules.map((r) => r.metric))

        const baselineSpecs: Array<{
          metric: AlertMetric
          operator: AlertOperator
          threshold: number
          forSeconds: number
          cooldownSec: number
          name: string
        }> = [
          {
            metric: AlertMetric.CPU,
            operator: AlertOperator.GT,
            threshold: 85,
            forSeconds: 120,
            cooldownSec: 600,
            name: `[${host.name}] CPU > 85%`
          },
          {
            metric: AlertMetric.MEM,
            operator: AlertOperator.GT,
            threshold: 90,
            forSeconds: 120,
            cooldownSec: 600,
            name: `[${host.name}] RAM > 90%`
          },
          {
            metric: AlertMetric.DISK,
            operator: AlertOperator.GT,
            threshold: 85,
            forSeconds: 60,
            cooldownSec: 1800,
            name: `[${host.name}] Disk > 85%`
          },
          {
            metric: AlertMetric.DOWN,
            operator: AlertOperator.EQ,
            threshold: 1,
            forSeconds: 60,
            cooldownSec: 600,
            name: `[${host.name}] Mất kết nối Host`
          }
        ]

        let newRulesCount = 0
        for (const spec of baselineSpecs) {
          if (coveredMetrics.has(spec.metric)) continue
          await AlertRuleRepository.create({
            name: spec.name,
            hostId: host.id,
            metric: spec.metric,
            operator: spec.operator,
            threshold: spec.threshold,
            forSeconds: spec.forSeconds,
            cooldownSec: spec.cooldownSec,
            enabled: true,
            userId: actor.id
          })
          newRulesCount++
        }
        if (newRulesCount > 0) {
          createdItems.push(`${newRulesCount} luật cảnh báo tài nguyên Host`)
        } else {
          createdItems.push('đã có đủ luật cảnh báo Host')
        }

        // 2. Ensure Website HTTP & SSL Monitor exists when domain is configured
        if (workflow.domain) {
          const monitorUrl = `${workflow.enableSslCertbot ? 'https' : 'http'}://${workflow.domain}`
          try {
            await assertSafeHttpUrl(monitorUrl)
            let monitorId = workflow.httpMonitorId
            const existingMonitor = monitorId
              ? await HttpMonitorRepository.findByIdAndUserId(monitorId, actor.id)
              : null

            if (!existingMonitor) {
              const createdMonitor = await HttpMonitorRepository.create({
                name: workflow.name,
                url: monitorUrl,
                intervalSec: 60,
                expectedStatus: 200,
                timeoutMs: 8000,
                slowThresholdMs: 3000,
                enabled: true,
                lastStatus: 'unknown',
                userId: actor.id
              })
              monitorId = createdMonitor.id
              await WorkflowRepository.update(workflow.id, actor.id, { httpMonitorId: monitorId })
            } else {
              await HttpMonitorRepository.update(existingMonitor.id, actor.id, {
                url: monitorUrl,
                enabled: true
              })
            }

            if (monitorId) {
              await HttpMonitorService.checkNow(monitorId, actor.id).catch(() => {})
              createdItems.push(`giám sát HTTP/SSL (${monitorUrl})`)
            }
          } catch {
            // Domain may not resolve publicly yet before DNS propagation; skip HTTP monitor gracefully
            createdItems.push('chờ trỏ DNS public cho tên miền')
          }
        }

        return {
          result: true,
          summary: `Đã kích hoạt: ${createdItems.join(' + ')}`
        }
      })

      // ─── Stage 8: Summary Notification (Success) ───────────────────────────
      await runStage('notify_summary', workflow.notifyOnFinish, 'Tắt gửi thông báo hoàn tất', async () => {
        const channels = await NotificationChannelRepository.findEnabledByUserId(actor.id)
        if (channels.length === 0) {
          return { result: 0, summary: 'Chưa bật kênh thông báo nào trong mục Cảnh báo' }
        }
        await NotificationDispatcher.sendToChannels(channels, {
          event: 'workflow.completed',
          timestamp: new Date().toISOString(),
          title: `✅ Workflow "${workflow.name}" hoàn tất thành công`,
          summary: `Dự án ${workflow.name} trên host ${host.name} đã được nhận diện stack (${detectedStack?.framework ?? 'auto'}), build/deploy thành công và bật giám sát tự động.`
        })
        return { result: channels.length, summary: `Đã gửi thông báo tới ${channels.length} kênh` }
      })

      const finishedAt = new Date()
      await WorkflowRunRepository.update(run.id, { status: 'success', finishedAt })
      await WorkflowRepository.update(workflow.id, actor.id, { lastRunStatus: 'success', lastRunAt: finishedAt })

      await recordAudit({
        userId: actor.id,
        actorEmail: actor.email,
        action: 'workflow.run',
        targetType: 'workflow',
        targetId: workflow.id,
        targetLabel: workflow.name,
        metadata: { runId: run.id, status: 'success', sourceType: workflow.sourceType },
        ipAddress: options.ipAddress
      })

      return (
        (await WorkflowRunRepository.findByIdAndUserId(run.id, actor.id)) ?? {
          ...run,
          status: 'success',
          steps,
          finishedAt
        }
      )
    } catch {
      // Mark remaining pending stages as skipped on failure
      for (const s of steps) {
        if (s.status === 'pending') {
          s.status = 'skipped'
          s.summary = 'Dừng do bước trước gặp lỗi'
        }
      }

      if (workflow.notifyOnFinish) {
        const notifyStage = steps.find((s) => s.key === 'notify_summary')
        try {
          const channels = await NotificationChannelRepository.findEnabledByUserId(actor.id)
          if (channels.length > 0) {
            await NotificationDispatcher.sendToChannels(channels, {
              event: 'workflow.failed',
              timestamp: new Date().toISOString(),
              title: `❌ Workflow "${workflow.name}" gặp sự cố`,
              summary: `Dừng tại bước "${failedStageTitle ?? 'unknown'}": ${failureReason ?? 'Lỗi không xác định'}`
            })
            if (notifyStage) {
              notifyStage.status = 'success'
              notifyStage.summary = `Đã gửi cảnh báo lỗi tới ${channels.length} kênh`
            }
          }
        } catch {
          // Ignore notification failure during error handling
        }
      }

      const finishedAt = new Date()
      await WorkflowRunRepository.update(run.id, { status: 'failed', steps: [...steps], finishedAt })
      await WorkflowRepository.update(workflow.id, actor.id, { lastRunStatus: 'failed', lastRunAt: finishedAt })

      await recordAudit({
        userId: actor.id,
        actorEmail: actor.email,
        action: 'workflow.run',
        targetType: 'workflow',
        targetId: workflow.id,
        targetLabel: workflow.name,
        metadata: { runId: run.id, status: 'failed', failedStage: failedStageTitle },
        ipAddress: options.ipAddress
      })

      return (
        (await WorkflowRunRepository.findByIdAndUserId(run.id, actor.id)) ?? {
          ...run,
          status: 'failed',
          steps,
          finishedAt
        }
      )
    }
  }
}

export default WorkflowOrchestrator
