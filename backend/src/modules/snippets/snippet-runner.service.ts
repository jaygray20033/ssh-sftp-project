import { NotFoundError } from '@common/errors'
import { execStream } from '@common/utils/ssh-exec-stream'

import { recordAudit } from '@modules/audit/audit.bus'
import HostRepository from '@modules/hosts/host.repository'
import SshService from '@modules/hosts/ssh.service'

import type { Host } from '@entities/host.entity'

import SnippetService from './snippet.service'

import type { RunSnippetMultiHostBody } from './dto'

const MAX_OUTPUT_CHARS = 8_192
const MAX_PARALLEL_SSH = 5

export interface HostSnippetRunResult {
  hostId: string
  hostName: string
  hostname: string
  ok: boolean
  exitCode: number | null
  timedOut: boolean
  durationMs: number
  stdout: string
  stderr: string
}

export interface MultiHostSnippetRunResponse {
  snippetId: string
  snippetName: string
  command: string
  timeoutSec: number
  results: HostSnippetRunResult[]
}

export const truncateSnippetOutput = (text: string, maxChars = MAX_OUTPUT_CHARS): string => {
  if (text.length <= maxChars) return text
  return `${text.slice(0, maxChars)}\n[... output truncated at ${Math.round(maxChars / 1024)} KB ...]`
}

class SnippetRunnerService {
  /**
   * Executes a saved snippet in parallel across multiple user-owned hosts (X01):
   * - Validates ownership of every target host upfront (prevents partial IDOR).
   * - Bounds concurrency, per-host timeout, and output size.
   * - Records an audit log entry (`snippet.multi_exec`).
   */
  static async runAcrossHosts(
    actor: { id: string; email: string },
    snippetId: string,
    body: RunSnippetMultiHostBody,
    ipAddress?: string
  ): Promise<MultiHostSnippetRunResponse> {
    const snippet = await SnippetService.getOwnedSnippet(snippetId, actor.id)

    const uniqueHostIds = [...new Set(body.hostIds)]
    const hosts: Host[] = []

    for (const hostId of uniqueHostIds) {
      const host = await HostRepository.findByIdAndUserId(hostId, actor.id)
      if (!host) {
        throw new NotFoundError(`Host not found: ${hostId}`)
      }
      hosts.push(host)
    }

    const timeoutMs = body.timeoutSec * 1000
    const results: HostSnippetRunResult[] = new Array(hosts.length)
    let cursor = 0

    const runWorker = async (): Promise<void> => {
      while (cursor < hosts.length) {
        const idx = cursor++
        const host = hosts[idx]
        results[idx] = await this.executeOnSingleHost(host, snippet.command, timeoutMs)
      }
    }

    const workerCount = Math.min(MAX_PARALLEL_SSH, hosts.length)
    await Promise.all(Array.from({ length: workerCount }, () => runWorker()))

    const succeededCount = results.filter((r) => r.ok).length
    const failedCount = results.length - succeededCount

    await recordAudit({
      userId: actor.id,
      actorEmail: actor.email,
      action: 'snippet.multi_exec',
      targetType: 'snippet',
      targetId: snippet.id,
      targetLabel: snippet.name,
      metadata: {
        hostCount: hosts.length,
        hostIds: hosts.map((h) => h.id),
        hostNames: hosts.map((h) => h.name),
        timeoutSec: body.timeoutSec,
        succeededCount,
        failedCount
      },
      ipAddress
    })

    return {
      snippetId: snippet.id,
      snippetName: snippet.name,
      command: snippet.command,
      timeoutSec: body.timeoutSec,
      results
    }
  }

  private static async executeOnSingleHost(
    host: Host,
    command: string,
    timeoutMs: number
  ): Promise<HostSnippetRunResult> {
    if (!host.hostKeyFingerprint) {
      return {
        hostId: host.id,
        hostName: host.name,
        hostname: host.hostname,
        ok: false,
        exitCode: null,
        timedOut: false,
        durationMs: 0,
        stdout: '',
        stderr: 'SSH host key has not been verified yet. Run connection test first.'
      }
    }

    const startedAt = Date.now()
    let client: Awaited<ReturnType<typeof SshService.connect>> | null = null

    try {
      client = await SshService.connect(host)
      const execRes = await execStream(client, command, { timeoutMs })
      const durationMs = Date.now() - startedAt
      const ok = !execRes.interrupted && execRes.exitCode === 0

      return {
        hostId: host.id,
        hostName: host.name,
        hostname: host.hostname,
        ok,
        exitCode: execRes.exitCode,
        timedOut: execRes.interrupted,
        durationMs,
        stdout: truncateSnippetOutput(execRes.stdout),
        stderr: truncateSnippetOutput(execRes.stderr)
      }
    } catch (err) {
      return {
        hostId: host.id,
        hostName: host.name,
        hostname: host.hostname,
        ok: false,
        exitCode: null,
        timedOut: false,
        durationMs: Date.now() - startedAt,
        stdout: '',
        stderr: truncateSnippetOutput(err instanceof Error ? err.message : 'SSH execution failed')
      }
    } finally {
      if (client) {
        client.removeAllListeners()
        client.on('error', () => {})
        client.end()
      }
    }
  }
}

export default SnippetRunnerService
