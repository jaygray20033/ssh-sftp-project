import logger from '@common/config/logger'
import { DeploymentStatus, DeploymentStepStatus, DeploymentTrigger } from '@common/constants/deploy.constant'
import { BadRequestError, ConflictError } from '@common/errors'
import { CryptoService } from '@common/services'
import { maskSecrets } from '@common/utils/mask-secrets'
import { safeHttpRequest, SafeHttpRequestOptions, SafeHttpResponse } from '@common/utils/safe-http'
import { shellQuote } from '@common/utils/shell-quote'
import { execStream, ExecStreamOptions, ExecStreamResult } from '@common/utils/ssh-exec-stream'

import SshService from '@modules/hosts/ssh.service'
import { buildGitSshEnvPrefix } from '@modules/projects/deploy-key.service'
import { decryptProjectEnv } from '@modules/projects/project.mapper'
import ProjectRepository from '@modules/projects/project.repository'
import { recordDeploymentMetric } from '@modules/prometheus/prometheus.service'

import type { DeploymentStep } from '@entities/deployment-step.entity'
import type { Deployment } from '@entities/deployment.entity'
import type { Host } from '@entities/host.entity'
import type { Project } from '@entities/project.entity'

import DeployLogHub from './deploy-log.hub'
import DeploymentStepRepository from './deployment-step.repository'
import DeploymentRepository from './deployment.repository'

import type { Client } from 'ssh2'

const STEP_TIMEOUTS_MS = {
  clone: 180_000,
  shared: 30_000,
  install: 300_000,
  build: 300_000,
  release: 30_000,
  restart: 120_000,
  health_check: 60_000,
  rollback: 120_000
} as const

export interface DeployRunnerDeps {
  connectSsh?: (host: Host) => Promise<Client>
  execCommand?: (client: Client, command: string, options?: ExecStreamOptions) => Promise<ExecStreamResult>
  writeStdinCommand?: (
    client: Client,
    command: string,
    stdinPayload: string,
    signal?: AbortSignal
  ) => Promise<ExecStreamResult>
  httpRequest?: (options: SafeHttpRequestOptions) => Promise<SafeHttpResponse>
  sleep?: (ms: number) => Promise<void>
  now?: () => Date
}

let lastGeneratedTimestamp = ''

export const generateReleaseTimestamp = (date = new Date()): string => {
  const pad = (n: number) => String(n).padStart(2, '0')
  let candidate = [
    date.getUTCFullYear(),
    pad(date.getUTCMonth() + 1),
    pad(date.getUTCDate()),
    pad(date.getUTCHours()),
    pad(date.getUTCMinutes()),
    pad(date.getUTCSeconds())
  ].join('')

  if (candidate <= lastGeneratedTimestamp) {
    candidate = String(BigInt(lastGeneratedTimestamp) + 1n).padStart(14, '0')
  }
  lastGeneratedTimestamp = candidate
  return candidate
}

export const formatDotenvContent = (envVars: Record<string, string>): string => {
  const keys = Object.keys(envVars).sort()
  if (keys.length === 0) return ''
  return `${keys.map((key) => `${key}=${shellQuote(envVars[key])}`).join('\n')}\n`
}

export const buildPruneReleasesCommand = (releasesDir: string, keepReleases: number): string => {
  const safeKeep = Math.max(1, Math.trunc(keepReleases))
  const qReleases = shellQuote(releasesDir)
  return `if [ -d ${qReleases} ]; then cd ${qReleases} && ls -1dt [0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9] 2>/dev/null | tail -n +${safeKeep + 1} | xargs -r rm -rf --; fi`
}

const defaultWriteStdin = (
  client: Client,
  command: string,
  stdinPayload: string,
  signal?: AbortSignal
): Promise<ExecStreamResult> =>
  new Promise((resolve) => {
    let settled = false
    let interrupted = false
    let stdout = ''
    let stderr = ''
    let exitCode: number | null = null

    const finish = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      resolve({ stdout, stderr, exitCode, interrupted })
    }

    let channelRef: { close: () => void } | null = null
    const onAbort = () => {
      interrupted = true
      channelRef?.close()
    }

    const timer = setTimeout(() => {
      interrupted = true
      channelRef?.close()
    }, 30_000)
    timer.unref()

    signal?.addEventListener('abort', onAbort, { once: true })

    client.exec(command, (err, stream) => {
      if (err) {
        interrupted = true
        finish()
        return
      }
      channelRef = stream
      stream.on('data', (c: Buffer) => (stdout += c.toString()))
      stream.stderr?.on?.('data', (c: Buffer) => (stderr += c.toString()))
      stream.on('exit', (code: number | null) => (exitCode = code))
      stream.on('close', finish)
      stream.write(stdinPayload, 'utf8')
      stream.end()
    })
  })

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms)
    t.unref()
  })

interface ActiveRunEntry {
  deploymentId: string
  projectId: string
  hostId: string
  controller: AbortController
}

class DeployRunner {
  private static readonly activeByProject = new Map<string, ActiveRunEntry>()

  static isProjectRunning(projectId: string): boolean {
    return this.activeByProject.has(projectId)
  }

  static assertProjectAvailable(projectId: string): void {
    if (this.activeByProject.has(projectId)) {
      throw new ConflictError('A deployment is already running for this project')
    }
  }

  static cancelDeployment(deploymentId: string): boolean {
    for (const entry of this.activeByProject.values()) {
      if (entry.deploymentId === deploymentId) {
        entry.controller.abort()
        return true
      }
    }
    return false
  }

  static cancelForHost(hostId: string): void {
    for (const entry of this.activeByProject.values()) {
      if (entry.hostId === hostId) {
        entry.controller.abort()
      }
    }
  }

  static resetForTests(): void {
    for (const entry of this.activeByProject.values()) {
      entry.controller.abort()
    }
    this.activeByProject.clear()
  }

  /** Starts a full deployment pipeline and returns the created `Deployment` once finished (or run in background). */
  static async startDeployment(
    project: Project,
    host: Host,
    triggeredBy: DeploymentTrigger,
    deps: DeployRunnerDeps = {}
  ): Promise<{ deployment: Deployment; completion: Promise<Deployment> }> {
    if (!host.hostKeyFingerprint) {
      throw new BadRequestError('HOST_KEY_UNVERIFIED: Run a connection test and trust the host key first')
    }
    this.assertProjectAvailable(project.id)

    const nowFn = deps.now ?? (() => new Date())
    const startedAt = nowFn()
    const releaseName = generateReleaseTimestamp(startedAt)
    const controller = new AbortController()

    const deployment = await DeploymentRepository.create({
      projectId: project.id,
      userId: project.userId,
      status: DeploymentStatus.RUNNING,
      commitSha: null,
      releaseName,
      isRollback: false,
      triggeredBy,
      startedAt,
      finishedAt: null,
      logExcerpt: null
    })

    const stepNames = ['clone', 'shared', 'install', 'build', 'release', 'restart', 'health_check'] as const
    const steps = await DeploymentStepRepository.createMany(
      stepNames.map((name, idx) => ({
        deploymentId: deployment.id,
        name,
        status: DeploymentStepStatus.PENDING,
        exitCode: null,
        durationMs: null,
        order: idx + 1
      }))
    )

    this.activeByProject.set(project.id, {
      deploymentId: deployment.id,
      projectId: project.id,
      hostId: host.id,
      controller
    })
    DeployLogHub.startRun(deployment.id)

    const completion = this.executeDeployPipeline(project, host, deployment, steps, controller.signal, deps).finally(
      () => {
        this.activeByProject.delete(project.id)
      }
    )

    return { deployment, completion }
  }

  /** Rolls `current` symlink back to the previous (or specified) release and restarts the service (D06). */
  static async startRollback(
    project: Project,
    host: Host,
    targetRelease?: string,
    deps: DeployRunnerDeps = {}
  ): Promise<{ deployment: Deployment; completion: Promise<Deployment> }> {
    if (!host.hostKeyFingerprint) {
      throw new BadRequestError('HOST_KEY_UNVERIFIED: Run a connection test and trust the host key first')
    }
    this.assertProjectAvailable(project.id)

    const nowFn = deps.now ?? (() => new Date())
    const controller = new AbortController()

    const deployment = await DeploymentRepository.create({
      projectId: project.id,
      userId: project.userId,
      status: DeploymentStatus.RUNNING,
      commitSha: null,
      releaseName: targetRelease ?? null,
      isRollback: true,
      triggeredBy: DeploymentTrigger.MANUAL,
      startedAt: nowFn(),
      finishedAt: null,
      logExcerpt: null
    })

    const stepNames = ['rollback', 'restart', 'health_check'] as const
    const steps = await DeploymentStepRepository.createMany(
      stepNames.map((name, idx) => ({
        deploymentId: deployment.id,
        name,
        status: DeploymentStepStatus.PENDING,
        exitCode: null,
        durationMs: null,
        order: idx + 1
      }))
    )

    this.activeByProject.set(project.id, {
      deploymentId: deployment.id,
      projectId: project.id,
      hostId: host.id,
      controller
    })
    DeployLogHub.startRun(deployment.id)

    const completion = this.executeRollbackPipeline(
      project,
      host,
      deployment,
      steps,
      targetRelease,
      controller.signal,
      deps
    ).finally(() => {
      this.activeByProject.delete(project.id)
    })

    return { deployment, completion }
  }

  private static collectProjectSecrets(project: Project): {
    envVars: Record<string, string>
    secretsToMask: string[]
  } {
    const envVars = decryptProjectEnv(project)
    const secretsToMask = Object.values(envVars).filter((v) => v.length >= 3)
    if (project.webhookSecret) {
      try {
        secretsToMask.push(CryptoService.decrypt(project.webhookSecret))
      } catch {
        // ignore
      }
    }
    return { envVars, secretsToMask }
  }

  private static async executeDeployPipeline(
    project: Project,
    host: Host,
    deployment: Deployment,
    steps: DeploymentStep[],
    signal: AbortSignal,
    deps: DeployRunnerDeps
  ): Promise<Deployment> {
    const connectSsh = deps.connectSsh ?? ((h) => SshService.connect(h))
    const execCmd = deps.execCommand ?? execStream
    const writeStdinCmd = deps.writeStdinCommand ?? defaultWriteStdin
    const httpRequest = deps.httpRequest ?? safeHttpRequest
    const sleep = deps.sleep ?? defaultSleep
    const nowFn = deps.now ?? (() => new Date())

    const { envVars, secretsToMask } = this.collectProjectSecrets(project)
    const mask = (text: string) => maskSecrets(text, secretsToMask)

    const deployPath = project.deployPath.replace(/\/+$/, '')
    const repoCacheDir = `${deployPath}/repo`
    const sharedDir = `${deployPath}/shared`
    const sharedEnvPath = `${sharedDir}/.env`
    const sharedUploadsDir = `${sharedDir}/uploads`
    const releasesDir = `${deployPath}/releases`
    const releaseDir = `${releasesDir}/${deployment.releaseName!}`
    const currentLink = `${deployPath}/current`

    const stepMap = new Map(steps.map((s) => [s.name, s]))
    let client: Client | null = null
    let previousRelease: string | null = project.currentRelease
    let finalStatus: DeploymentStatus

    const log = (stepName: string, text: string) => {
      DeployLogHub.publishLog(deployment.id, stepName, mask(text))
    }

    const runShellStep = async (
      stepName: keyof typeof STEP_TIMEOUTS_MS,
      command: string,
      skipWhenEmpty?: string
    ): Promise<ExecStreamResult | null> => {
      const step = stepMap.get(stepName)!
      if (signal.aborted) {
        await this.markStep(deployment.id, step, DeploymentStepStatus.CANCELLED, null, 0)
        throw new AbortError()
      }

      if (skipWhenEmpty !== undefined && !skipWhenEmpty.trim()) {
        await this.markStep(deployment.id, step, DeploymentStepStatus.SKIPPED, 0, 0)
        log(stepName, `[${stepName}] Skipped (no command configured)\n`)
        return null
      }

      const stepStart = Date.now()
      await this.markStep(deployment.id, step, DeploymentStepStatus.RUNNING, null, null)
      if (signal.aborted) {
        await this.markStep(deployment.id, step, DeploymentStepStatus.CANCELLED, null, 0)
        throw new AbortError()
      }
      log(stepName, `\n==> Step: ${stepName}\n`)

      const res = await execCmd(client!, command, {
        timeoutMs: STEP_TIMEOUTS_MS[stepName],
        signal,
        onStdout: (chunk) => log(stepName, chunk),
        onStderr: (chunk) => log(stepName, chunk)
      })
      const durationMs = Date.now() - stepStart

      if (signal.aborted) {
        await this.markStep(deployment.id, step, DeploymentStepStatus.CANCELLED, res.exitCode, durationMs)
        throw new AbortError()
      }

      if (res.interrupted || res.exitCode !== 0) {
        if (res.interrupted) log(stepName, `\n[${stepName}] Timed out or interrupted\n`)
        await this.markStep(deployment.id, step, DeploymentStepStatus.FAILED, res.exitCode ?? -1, durationMs)
        throw new StepFailedError(stepName)
      }

      await this.markStep(deployment.id, step, DeploymentStepStatus.SUCCESS, 0, durationMs)
      return res
    }

    try {
      client = await connectSsh(host)

      // 1. Clone / fetch & checkout clean release directory
      const gitEnv = buildGitSshEnvPrefix(deployPath)
      const qRepoUrl = shellQuote(project.repoUrl)
      const qBranch = shellQuote(project.branch)
      const qRepoCache = shellQuote(repoCacheDir)
      const qReleasesDir = shellQuote(releasesDir)
      const qReleaseDir = shellQuote(releaseDir)
      const cloneCmd = [
        `set -e`,
        `mkdir -p -- ${qReleasesDir}`,
        `if [ -d ${shellQuote(`${repoCacheDir}/.git`)} ]; then`,
        `  cd ${qRepoCache} && ${gitEnv} git remote set-url origin ${qRepoUrl} && ${gitEnv} git fetch --depth 1 origin ${qBranch}`,
        `else`,
        `  rm -rf -- ${qRepoCache} && ${gitEnv} git clone --depth 1 --branch ${qBranch} -- ${qRepoUrl} ${qRepoCache}`,
        `fi`,
        `cd ${qRepoCache} && git checkout -f FETCH_HEAD 2>/dev/null || git checkout -f ${qBranch}`,
        `SHA=$(git rev-parse HEAD)`,
        `mkdir -p -- ${qReleaseDir}`,
        `git archive HEAD | tar -x -C ${qReleaseDir}`,
        `echo "__COMMIT_SHA__:$SHA"`
      ].join('\n')

      const cloneRes = await runShellStep('clone', cloneCmd)
      const shaMatch = /__COMMIT_SHA__:([0-9a-f]{7,40})/i.exec(cloneRes?.stdout ?? '')
      if (shaMatch) {
        deployment.commitSha = shaMatch[1]
        await DeploymentRepository.update(deployment.id, { commitSha: shaMatch[1] })
      }

      // 2. Shared .env (via SSH stdin — never exposed on command line / ps!) & shared/uploads symlink
      const sharedStep = stepMap.get('shared')!
      if (signal.aborted) throw new AbortError()
      const sharedStart = Date.now()
      await this.markStep(deployment.id, sharedStep, DeploymentStepStatus.RUNNING, null, null)
      log('shared', `\n==> Step: shared (.env & uploads)\n`)

      const dotenvContent = formatDotenvContent(envVars)
      const writeEnvCmd = [
        `set -e`,
        `umask 077`,
        `mkdir -p -- ${shellQuote(sharedDir)} ${shellQuote(sharedUploadsDir)}`,
        `cat > ${shellQuote(sharedEnvPath)}`,
        `ln -sfn -- ${shellQuote(sharedEnvPath)} ${shellQuote(`${releaseDir}/.env`)}`,
        `rm -rf -- ${shellQuote(`${releaseDir}/uploads`)}`,
        `ln -sfn -- ${shellQuote(sharedUploadsDir)} ${shellQuote(`${releaseDir}/uploads`)}`
      ].join(' && ')

      const sharedRes = await writeStdinCmd(client, writeEnvCmd, dotenvContent, signal)
      const sharedDuration = Date.now() - sharedStart
      if (signal.aborted) {
        await this.markStep(
          deployment.id,
          sharedStep,
          DeploymentStepStatus.CANCELLED,
          sharedRes.exitCode,
          sharedDuration
        )
        throw new AbortError()
      }
      if (sharedRes.interrupted || sharedRes.exitCode !== 0) {
        log('shared', sharedRes.stderr || 'Could not prepare shared directory\n')
        await this.markStep(
          deployment.id,
          sharedStep,
          DeploymentStepStatus.FAILED,
          sharedRes.exitCode ?? -1,
          sharedDuration
        )
        throw new StepFailedError('shared')
      }
      log('shared', `Linked shared/.env (${Object.keys(envVars).length} keys) and shared/uploads\n`)
      await this.markStep(deployment.id, sharedStep, DeploymentStepStatus.SUCCESS, 0, sharedDuration)

      const nodePkgPathSnippet = [
        'export PATH="$HOME/.local/bin:$PATH"',
        'if ! command -v pnpm >/dev/null 2>&1 && command -v corepack >/dev/null 2>&1; then mkdir -p "$HOME/.local/bin" && corepack enable --install-directory "$HOME/.local/bin" >/dev/null 2>&1 || true; fi'
      ].join('; ')
      const sourceEnvSnippet = `${nodePkgPathSnippet}; set -a; [ -f ${shellQuote(sharedEnvPath)} ] && . ${shellQuote(sharedEnvPath)}; set +a`

      // 3. Install (force NODE_ENV=development + HUSKY=0 during install so TypeScript/Vite/NestJS devDependencies install cleanly)
      await runShellStep(
        'install',
        `set -e; cd ${qReleaseDir}; ${sourceEnvSnippet}; export CI=true HUSKY=0 NODE_ENV=development; ${project.installCommand}`,
        project.installCommand
      )

      // 4. Build
      await runShellStep(
        'build',
        `set -e; cd ${qReleaseDir}; ${sourceEnvSnippet}; ${project.buildCommand}`,
        project.buildCommand
      )

      // 5. Release (read previous symlink target, then switch current -> new release)
      const releaseCmd = [
        `set -e`,
        `PREV=$(readlink -- ${shellQuote(currentLink)} 2>/dev/null || true)`,
        `ln -sfn -- ${qReleaseDir} ${shellQuote(currentLink)}`,
        `echo "__PREV_RELEASE__:$PREV"`
      ].join('\n')
      const releaseRes = await runShellStep('release', releaseCmd)
      const prevMatch = /__PREV_RELEASE__:(.+)/.exec(releaseRes?.stdout ?? '')
      if (prevMatch && prevMatch[1].trim()) {
        const base = prevMatch[1].trim().replace(/\/+$/, '').split('/').pop() ?? ''
        if (/^[0-9]{14}$/.test(base) && base !== deployment.releaseName) {
          previousRelease = base
        }
      }
      await ProjectRepository.updateCurrentRelease(project.id, deployment.releaseName!)

      // 6. Restart
      await runShellStep(
        'restart',
        `set -e; cd ${shellQuote(currentLink)}; ${sourceEnvSnippet}; ${project.startCommand}`,
        project.startCommand
      )

      // 7. Health check + Auto-Rollback (D07)
      const hcStep = stepMap.get('health_check')!
      if (!project.healthCheckUrl) {
        await this.markStep(deployment.id, hcStep, DeploymentStepStatus.SKIPPED, 0, 0)
        log('health_check', '[health_check] Skipped (no healthCheckUrl configured)\n')
      } else {
        const hcStart = Date.now()
        await this.markStep(deployment.id, hcStep, DeploymentStepStatus.RUNNING, null, null)
        log('health_check', `\n==> Step: health_check (${project.healthCheckUrl})\n`)

        let healthy = false
        const maxAttempts = Math.max(1, project.healthCheckRetries)
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          if (signal.aborted) throw new AbortError()
          try {
            const hcRes = await httpRequest({
              url: project.healthCheckUrl,
              method: 'GET',
              timeoutMs: 5_000
            })
            log('health_check', `Attempt ${attempt}/${maxAttempts}: HTTP ${hcRes.statusCode} (${hcRes.responseMs}ms)\n`)
            if (hcRes.statusCode >= 200 && hcRes.statusCode < 400) {
              healthy = true
              break
            }
          } catch (err) {
            log(
              'health_check',
              `Attempt ${attempt}/${maxAttempts} failed: ${err instanceof Error ? err.message : String(err)}\n`
            )
          }
          if (attempt < maxAttempts) {
            await sleep(2_000)
          }
        }

        const hcDuration = Date.now() - hcStart
        if (!healthy) {
          await this.markStep(deployment.id, hcStep, DeploymentStepStatus.FAILED, 1, hcDuration)
          if (project.autoRollback && previousRelease) {
            const prevDir = `${releasesDir}/${previousRelease}`
            log('health_check', `\n[Auto-Rollback] Reverting current -> ${previousRelease}...\n`)
            const rbCmd = `set -e; if [ -d ${shellQuote(prevDir)} ]; then ln -sfn -- ${shellQuote(prevDir)} ${shellQuote(currentLink)} && cd ${shellQuote(currentLink)} && ${sourceEnvSnippet} && ${project.startCommand || 'true'}; else exit 1; fi`
            const rbRes = await execCmd(client, rbCmd, { timeoutMs: STEP_TIMEOUTS_MS.rollback })
            if (!rbRes.interrupted && rbRes.exitCode === 0) {
              await ProjectRepository.updateCurrentRelease(project.id, previousRelease)
              log('health_check', `[Auto-Rollback] Restored release ${previousRelease} successfully.\n`)
              finalStatus = DeploymentStatus.ROLLED_BACK
              throw new AutoRolledBackSignal()
            }
            log('health_check', `[Auto-Rollback] Failed to restore ${previousRelease}: ${rbRes.stderr}\n`)
          }
          throw new StepFailedError('health_check')
        }

        await this.markStep(deployment.id, hcStep, DeploymentStepStatus.SUCCESS, 0, hcDuration)
      }

      // Prune old releases now that the new release is verified healthy (D06)
      await execCmd(client, buildPruneReleasesCommand(releasesDir, project.keepReleases), { timeoutMs: 15_000 })

      finalStatus = DeploymentStatus.SUCCESS
    } catch (err) {
      if (err instanceof AbortError || signal.aborted) {
        finalStatus = DeploymentStatus.CANCELLED
        await DeploymentStepRepository.cancelPendingForDeployment(deployment.id)
        log('deploy', '\n[ShellDeck] Deployment cancelled by user.\n')
      } else if (err instanceof AutoRolledBackSignal) {
        finalStatus = DeploymentStatus.ROLLED_BACK
      } else if (err instanceof StepFailedError) {
        finalStatus = DeploymentStatus.FAILED
      } else {
        finalStatus = DeploymentStatus.FAILED
        log('deploy', `\n[ShellDeck] Deployment failed: ${err instanceof Error ? err.message : String(err)}\n`)
        logger.warn({ deploymentId: deployment.id, err }, 'Deployment pipeline failed')
      }
    } finally {
      client?.end()
    }

    const finishedAt = nowFn()
    const logExcerpt = DeployLogHub.finishRun(deployment.id, finalStatus)
    await DeploymentRepository.update(deployment.id, {
      status: finalStatus,
      finishedAt,
      logExcerpt
    })

    if (
      finalStatus === DeploymentStatus.SUCCESS ||
      finalStatus === DeploymentStatus.FAILED ||
      finalStatus === DeploymentStatus.CANCELLED ||
      finalStatus === DeploymentStatus.ROLLED_BACK
    ) {
      recordDeploymentMetric(finalStatus)
    }

    return {
      ...deployment,
      status: finalStatus,
      finishedAt,
      logExcerpt
    } as Deployment
  }

  private static async executeRollbackPipeline(
    project: Project,
    host: Host,
    deployment: Deployment,
    steps: DeploymentStep[],
    requestedRelease: string | undefined,
    signal: AbortSignal,
    deps: DeployRunnerDeps
  ): Promise<Deployment> {
    const connectSsh = deps.connectSsh ?? ((h) => SshService.connect(h))
    const execCmd = deps.execCommand ?? execStream
    const httpRequest = deps.httpRequest ?? safeHttpRequest
    const nowFn = deps.now ?? (() => new Date())

    const { secretsToMask } = this.collectProjectSecrets(project)
    const mask = (text: string) => maskSecrets(text, secretsToMask)
    const log = (stepName: string, text: string) => {
      DeployLogHub.publishLog(deployment.id, stepName, mask(text))
    }

    const deployPath = project.deployPath.replace(/\/+$/, '')
    const sharedEnvPath = `${deployPath}/shared/.env`
    const releasesDir = `${deployPath}/releases`
    const currentLink = `${deployPath}/current`
    const sourceEnvSnippet = `set -a; [ -f ${shellQuote(sharedEnvPath)} ] && . ${shellQuote(sharedEnvPath)}; set +a`

    const stepMap = new Map(steps.map((s) => [s.name, s]))
    let client: Client | null = null
    let finalStatus: DeploymentStatus

    try {
      client = await connectSsh(host)

      // 1. Discover & switch to target release
      const rbStep = stepMap.get('rollback')!
      const rbStart = Date.now()
      await this.markStep(deployment.id, rbStep, DeploymentStepStatus.RUNNING, null, null)
      log('rollback', '\n==> Step: rollback\n')

      const listRes = await execCmd(
        client,
        `CUR=$(readlink -- ${shellQuote(currentLink)} 2>/dev/null || true); echo "__CUR__:$CUR"; ls -1dt ${shellQuote(releasesDir)}/[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9] 2>/dev/null || true`,
        { timeoutMs: 15_000, signal }
      )

      const lines = listRes.stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
      const curLine = lines.find((l) => l.startsWith('__CUR__:')) ?? '__CUR__:'
      const currentBase = curLine.slice(8).replace(/\/+$/, '').split('/').pop() || project.currentRelease || ''
      const availableReleases = lines
        .filter((l) => !l.startsWith('__CUR__:'))
        .map((p) => p.replace(/\/+$/, '').split('/').pop() ?? '')
        .filter((r) => /^[0-9]{14}$/.test(r))

      let target = requestedRelease
      if (target) {
        if (!availableReleases.includes(target)) {
          await this.markStep(deployment.id, rbStep, DeploymentStepStatus.FAILED, 1, Date.now() - rbStart)
          log('rollback', `Release ${target} does not exist on host.\n`)
          throw new StepFailedError('rollback')
        }
      } else {
        const curIdx = availableReleases.indexOf(currentBase)
        target = curIdx >= 0 ? availableReleases[curIdx + 1] : availableReleases[1]
        if (!target) {
          await this.markStep(deployment.id, rbStep, DeploymentStepStatus.FAILED, 1, Date.now() - rbStart)
          log('rollback', 'No previous release available to roll back to.\n')
          throw new StepFailedError('rollback')
        }
      }

      const targetDir = `${releasesDir}/${target}`
      const switchRes = await execCmd(client, `ln -sfn -- ${shellQuote(targetDir)} ${shellQuote(currentLink)}`, {
        timeoutMs: 15_000,
        signal
      })
      if (switchRes.interrupted || switchRes.exitCode !== 0) {
        await this.markStep(
          deployment.id,
          rbStep,
          DeploymentStepStatus.FAILED,
          switchRes.exitCode ?? -1,
          Date.now() - rbStart
        )
        throw new StepFailedError('rollback')
      }

      deployment.releaseName = target
      await DeploymentRepository.update(deployment.id, { releaseName: target })
      await ProjectRepository.updateCurrentRelease(project.id, target)
      log('rollback', `Switched current -> releases/${target}\n`)
      await this.markStep(deployment.id, rbStep, DeploymentStepStatus.SUCCESS, 0, Date.now() - rbStart)

      // 2. Restart
      const restartStep = stepMap.get('restart')!
      if (!project.startCommand.trim()) {
        await this.markStep(deployment.id, restartStep, DeploymentStepStatus.SKIPPED, 0, 0)
      } else {
        const rsStart = Date.now()
        await this.markStep(deployment.id, restartStep, DeploymentStepStatus.RUNNING, null, null)
        log('restart', '\n==> Step: restart\n')
        const rsRes = await execCmd(
          client,
          `set -e; cd ${shellQuote(currentLink)}; ${sourceEnvSnippet}; ${project.startCommand}`,
          {
            timeoutMs: STEP_TIMEOUTS_MS.restart,
            signal,
            onStdout: (c) => log('restart', c),
            onStderr: (c) => log('restart', c)
          }
        )
        const rsDur = Date.now() - rsStart
        if (rsRes.interrupted || rsRes.exitCode !== 0) {
          await this.markStep(deployment.id, restartStep, DeploymentStepStatus.FAILED, rsRes.exitCode ?? -1, rsDur)
          throw new StepFailedError('restart')
        }
        await this.markStep(deployment.id, restartStep, DeploymentStepStatus.SUCCESS, 0, rsDur)
      }

      // 3. Optional health check
      const hcStep = stepMap.get('health_check')!
      if (!project.healthCheckUrl) {
        await this.markStep(deployment.id, hcStep, DeploymentStepStatus.SKIPPED, 0, 0)
      } else {
        const hcStart = Date.now()
        await this.markStep(deployment.id, hcStep, DeploymentStepStatus.RUNNING, null, null)
        const hcRes = await httpRequest({ url: project.healthCheckUrl, method: 'GET', timeoutMs: 5_000 })
        const hcDur = Date.now() - hcStart
        if (hcRes.statusCode < 200 || hcRes.statusCode >= 400) {
          await this.markStep(deployment.id, hcStep, DeploymentStepStatus.FAILED, 1, hcDur)
          throw new StepFailedError('health_check')
        }
        await this.markStep(deployment.id, hcStep, DeploymentStepStatus.SUCCESS, 0, hcDur)
      }

      finalStatus = DeploymentStatus.ROLLED_BACK
    } catch (err) {
      if (signal.aborted) {
        finalStatus = DeploymentStatus.CANCELLED
        await DeploymentStepRepository.cancelPendingForDeployment(deployment.id)
      } else {
        finalStatus = DeploymentStatus.FAILED
        if (!(err instanceof StepFailedError)) {
          log('rollback', `\n[ShellDeck] Rollback failed: ${err instanceof Error ? err.message : String(err)}\n`)
        }
      }
    } finally {
      client?.end()
    }

    const finishedAt = nowFn()
    const logExcerpt = DeployLogHub.finishRun(deployment.id, finalStatus)
    await DeploymentRepository.update(deployment.id, { status: finalStatus, finishedAt, logExcerpt })
    recordDeploymentMetric(finalStatus === DeploymentStatus.ROLLED_BACK ? 'rolled_back' : 'failed')

    return {
      ...deployment,
      status: finalStatus,
      finishedAt,
      logExcerpt
    } as Deployment
  }

  private static async markStep(
    deploymentId: string,
    step: DeploymentStep,
    status: DeploymentStepStatus,
    exitCode: number | null,
    durationMs: number | null
  ): Promise<void> {
    step.status = status
    step.exitCode = exitCode
    step.durationMs = durationMs
    await DeploymentStepRepository.update(step.id, { status, exitCode, durationMs })
    DeployLogHub.publishStep(deploymentId, {
      name: step.name,
      status,
      order: step.order,
      exitCode,
      durationMs
    })
  }
}

class AbortError extends Error {}
class StepFailedError extends Error {
  constructor(public readonly stepName: string) {
    super(`Step "${stepName}" failed`)
  }
}
class AutoRolledBackSignal extends Error {}

export default DeployRunner
