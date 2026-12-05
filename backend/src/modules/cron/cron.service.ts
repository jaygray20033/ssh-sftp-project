import { BadRequestError, NotFoundError } from '@common/errors'
import { execStream } from '@common/utils/ssh-exec-stream'

import { recordAudit } from '@modules/audit/audit.bus'
import HostRepository from '@modules/hosts/host.repository'
import SshService from '@modules/hosts/ssh.service'
import { execWithStdin } from '@modules/nginx/nginx.service'

import type { Host } from '@entities/host.entity'

import {
  parseCrontabDocument,
  serializeCrontabDocument,
  validateCronExpression,
  type CronJobItem,
  type ParsedCrontabDocument
} from './cron.parser'

import type { CreateCronJobBody, UpdateCronJobBody } from './dto/cron.dto'

class CronService {
  private static async getVerifiedHost(hostId: string, userId: string): Promise<Host> {
    const host = await HostRepository.findByIdAndUserId(hostId, userId)
    if (!host) throw new NotFoundError('Host not found')
    if (!host.hostKeyFingerprint) {
      throw new BadRequestError('SSH host key is not verified yet. Run connection test first.')
    }
    return host
  }

  private static async readRemoteCrontab(host: Host): Promise<ParsedCrontabDocument> {
    const client = await SshService.connect(host)
    try {
      const res = await execStream(client, 'crontab -l 2>/dev/null || true', { timeoutMs: 12_000 })
      return parseCrontabDocument(res.stdout)
    } finally {
      client.removeAllListeners()
      client.on('error', () => {})
      client.end()
    }
  }

  private static async writeRemoteCrontab(host: Host, doc: ParsedCrontabDocument): Promise<void> {
    const serialized = serializeCrontabDocument(doc)
    const client = await SshService.connect(host)
    try {
      if (!serialized.trim()) {
        await execStream(client, 'crontab -r 2>/dev/null || true', { timeoutMs: 12_000 })
        return
      }
      const res = await execWithStdin(client, 'crontab -', serialized, 15_000)
      if (res.exitCode !== 0) {
        throw new BadRequestError(res.stderr.trim() || 'Remote crontab rejected the configuration')
      }
    } finally {
      client.removeAllListeners()
      client.on('error', () => {})
      client.end()
    }
  }

  static async listJobs(userId: string, hostId: string): Promise<{ jobs: CronJobItem[] }> {
    const host = await this.getVerifiedHost(hostId, userId)
    const doc = await this.readRemoteCrontab(host)
    return { jobs: doc.jobs }
  }

  static async createJob(
    actor: { id: string; email: string },
    hostId: string,
    body: CreateCronJobBody,
    ipAddress?: string
  ): Promise<{ jobs: CronJobItem[] }> {
    const check = validateCronExpression(body.expression)
    if (!check.valid) throw new BadRequestError(check.reason ?? 'Invalid cron expression')

    const host = await this.getVerifiedHost(hostId, actor.id)
    const doc = await this.readRemoteCrontab(host)

    const newJob: CronJobItem = {
      id: `job-${doc.jobs.length + 1}`,
      expression: body.expression.trim(),
      command: body.command.trim(),
      label: body.label?.trim() || null,
      enabled: body.enabled
    }

    doc.nodes.push({ kind: 'job', job: newJob })
    await this.writeRemoteCrontab(host, doc)

    await recordAudit({
      userId: actor.id,
      actorEmail: actor.email,
      action: 'cron.create',
      targetType: 'host',
      targetId: host.id,
      targetLabel: host.name,
      metadata: { expression: newJob.expression, label: newJob.label, enabled: newJob.enabled },
      ipAddress
    })

    return this.listJobs(actor.id, hostId)
  }

  static async updateJob(
    actor: { id: string; email: string },
    hostId: string,
    jobId: string,
    body: UpdateCronJobBody,
    ipAddress?: string
  ): Promise<{ jobs: CronJobItem[] }> {
    if (body.expression !== undefined) {
      const check = validateCronExpression(body.expression)
      if (!check.valid) throw new BadRequestError(check.reason ?? 'Invalid cron expression')
    }

    const host = await this.getVerifiedHost(hostId, actor.id)
    const doc = await this.readRemoteCrontab(host)

    const targetNode = doc.nodes.find((n) => n.kind === 'job' && n.job.id === jobId)
    if (!targetNode || targetNode.kind !== 'job') {
      throw new NotFoundError('Cron job not found')
    }

    if (body.expression !== undefined) targetNode.job.expression = body.expression.trim()
    if (body.command !== undefined) targetNode.job.command = body.command.trim()
    if (body.label !== undefined) targetNode.job.label = body.label?.trim() || null
    if (body.enabled !== undefined) targetNode.job.enabled = body.enabled

    await this.writeRemoteCrontab(host, doc)

    await recordAudit({
      userId: actor.id,
      actorEmail: actor.email,
      action: 'cron.update',
      targetType: 'host',
      targetId: host.id,
      targetLabel: host.name,
      metadata: { jobId, expression: targetNode.job.expression, enabled: targetNode.job.enabled },
      ipAddress
    })

    return this.listJobs(actor.id, hostId)
  }

  static async deleteJob(
    actor: { id: string; email: string },
    hostId: string,
    jobId: string,
    ipAddress?: string
  ): Promise<{ jobs: CronJobItem[] }> {
    const host = await this.getVerifiedHost(hostId, actor.id)
    const doc = await this.readRemoteCrontab(host)

    const idx = doc.nodes.findIndex((n) => n.kind === 'job' && n.job.id === jobId)
    if (idx === -1) {
      throw new NotFoundError('Cron job not found')
    }

    doc.nodes.splice(idx, 1)
    await this.writeRemoteCrontab(host, doc)

    await recordAudit({
      userId: actor.id,
      actorEmail: actor.email,
      action: 'cron.delete',
      targetType: 'host',
      targetId: host.id,
      targetLabel: host.name,
      metadata: { jobId },
      ipAddress
    })

    return this.listJobs(actor.id, hostId)
  }
}

export default CronService
