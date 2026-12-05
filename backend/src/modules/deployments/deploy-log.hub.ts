import { WebSocket } from 'ws'

import { DEPLOY_LOG_EXCERPT_MAX_BYTES, DeploymentStatus, DeploymentStepStatus } from '@common/constants/deploy.constant'

export const TRUNCATED_LOG_BANNER = '[... log truncated: showing last 200 KB ...]\n'

export type DeployWsFrame =
  | {
      type: 'step'
      step: {
        name: string
        status: DeploymentStepStatus
        order: number
        exitCode: number | null
        durationMs: number | null
      }
    }
  | { type: 'log'; step: string; data: string; timestamp: string }
  | { type: 'replay'; frames: DeployWsFrame[]; logExcerpt?: string }
  | { type: 'done'; status: DeploymentStatus }
  | { type: 'error'; code: string; message: string }

/**
 * Keeps at most `maxBytes` UTF-8 bytes from the tail of `rawLog`, cutting cleanly at a line boundary
 * and prepending a clear truncation notice when trimmed (D04).
 */
export const truncateLogExcerpt = (rawLog: string, maxBytes = DEPLOY_LOG_EXCERPT_MAX_BYTES): string => {
  const buf = Buffer.from(rawLog, 'utf8')
  if (buf.byteLength <= maxBytes) return rawLog

  const bannerBytes = Buffer.byteLength(TRUNCATED_LOG_BANNER, 'utf8')
  const tailBudget = Math.max(256, maxBytes - bannerBytes)
  const sliced = buf.subarray(buf.byteLength - tailBudget)
  // Advance to the first newline so we never split a multi-byte UTF-8 sequence at the cut point.
  const firstNewline = sliced.indexOf(0x0a)
  const cleanTail = (firstNewline !== -1 ? sliced.subarray(firstNewline + 1) : sliced).toString('utf8')

  return `${TRUNCATED_LOG_BANNER}${cleanTail}`
}

interface ActiveLogRun {
  frames: DeployWsFrame[]
  rawLog: string
  subscribers: Set<WebSocket>
  finishedStatus?: DeploymentStatus
  cleanupTimer?: NodeJS.Timeout
}

class DeployLogHub {
  private static readonly runs = new Map<string, ActiveLogRun>()

  static startRun(deploymentId: string): void {
    const existing = this.runs.get(deploymentId)
    if (existing?.cleanupTimer) clearTimeout(existing.cleanupTimer)
    this.runs.set(deploymentId, {
      frames: [],
      rawLog: '',
      subscribers: new Set()
    })
  }

  static publishStep(
    deploymentId: string,
    step: {
      name: string
      status: DeploymentStepStatus
      order: number
      exitCode?: number | null
      durationMs?: number | null
    }
  ): void {
    const run = this.runs.get(deploymentId)
    if (!run) return
    const frame: DeployWsFrame = {
      type: 'step',
      step: {
        name: step.name,
        status: step.status,
        order: step.order,
        exitCode: step.exitCode ?? null,
        durationMs: step.durationMs ?? null
      }
    }
    run.frames.push(frame)
    this.broadcast(run, frame)
  }

  static publishLog(deploymentId: string, stepName: string, chunk: string): void {
    const run = this.runs.get(deploymentId)
    if (!run || !chunk) return

    run.rawLog += chunk
    // Prevent unbounded RAM growth during huge builds while preserving > 200KB tail.
    if (run.rawLog.length > DEPLOY_LOG_EXCERPT_MAX_BYTES * 2) {
      run.rawLog = truncateLogExcerpt(run.rawLog, DEPLOY_LOG_EXCERPT_MAX_BYTES)
    }

    const frame: DeployWsFrame = {
      type: 'log',
      step: stepName,
      data: chunk,
      timestamp: new Date().toISOString()
    }
    if (run.frames.length < 2000) {
      run.frames.push(frame)
    }
    this.broadcast(run, frame)
  }

  static getExcerptSnapshot(deploymentId: string): string {
    const run = this.runs.get(deploymentId)
    return run ? truncateLogExcerpt(run.rawLog) : ''
  }

  static finishRun(deploymentId: string, status: DeploymentStatus): string {
    const run = this.runs.get(deploymentId)
    if (!run) return ''

    run.finishedStatus = status
    const excerpt = truncateLogExcerpt(run.rawLog)
    const doneFrame: DeployWsFrame = { type: 'done', status }
    run.frames.push(doneFrame)
    this.broadcast(run, doneFrame)

    // Keep replay buffer briefly in memory for clients reconnecting right as deployment finishes.
    run.cleanupTimer = setTimeout(() => {
      this.runs.delete(deploymentId)
    }, 30_000)
    run.cleanupTimer.unref()

    return excerpt
  }

  static subscribe(deploymentId: string, ws: WebSocket): (() => void) | null {
    const run = this.runs.get(deploymentId)
    if (!run) return null

    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'replay', frames: run.frames } satisfies DeployWsFrame))
    }

    if (!run.finishedStatus) {
      run.subscribers.add(ws)
    }

    return () => {
      run.subscribers.delete(ws)
    }
  }

  static resetForTests(): void {
    for (const run of this.runs.values()) {
      if (run.cleanupTimer) clearTimeout(run.cleanupTimer)
    }
    this.runs.clear()
  }

  private static broadcast(run: ActiveLogRun, frame: DeployWsFrame): void {
    const raw = JSON.stringify(frame)
    for (const ws of run.subscribers) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(raw)
      }
    }
  }
}

export default DeployLogHub
