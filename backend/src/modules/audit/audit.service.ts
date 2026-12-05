import { USER_ROLE, type UserRole } from '@common/constants'
import { ForbiddenError } from '@common/errors'
import type { Paginated } from '@common/types'

import type { AuditLog } from '@entities/audit-log.entity'

import AuditRepository from './audit.repository'

import type { AuditEventPayload } from './audit.bus'
import type { ListAuditLogsQuery } from './dto/audit.dto'

export interface AuditLogView {
  id: string
  userId: string | null
  actorEmail: string | null
  action: string
  targetType: string
  targetId: string | null
  targetLabel: string | null
  metadata: Record<string, unknown> | null
  ipAddress: string | null
  createdAt: string
}

const SCRUBBED_METADATA_KEY_REGEX = /password|secret|token|privatekey|passphrase|apikey|encrypted/i

export const sanitizeAuditMetadata = (
  raw: Record<string, unknown> | null | undefined
): Record<string, unknown> | null => {
  if (!raw || typeof raw !== 'object') return null
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(raw)) {
    if (SCRUBBED_METADATA_KEY_REGEX.test(k)) {
      out[k] = '[REDACTED]'
      continue
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = sanitizeAuditMetadata(v as Record<string, unknown>)
    } else {
      out[k] = v
    }
  }
  return out
}

const toAuditLogView = (row: AuditLog): AuditLogView => ({
  id: row.id,
  userId: row.userId,
  actorEmail: row.actorEmail,
  action: row.action,
  targetType: row.targetType,
  targetId: row.targetId,
  targetLabel: row.targetLabel,
  metadata: row.metadata,
  ipAddress: row.ipAddress,
  createdAt: row.createdAt.toISOString()
})

class AuditService {
  static async persist(event: AuditEventPayload): Promise<void> {
    await AuditRepository.create({
      userId: event.userId,
      actorEmail: event.actorEmail ?? null,
      action: event.action,
      targetType: event.targetType,
      targetId: event.targetId ?? null,
      targetLabel: event.targetLabel ?? null,
      metadata: sanitizeAuditMetadata(event.metadata),
      ipAddress: event.ipAddress ?? null
    })
  }

  static async listAuditLogs(
    requester: { id: string; role: UserRole },
    query: ListAuditLogsQuery
  ): Promise<Paginated<AuditLogView>> {
    if (query.scope === 'all' && requester.role !== USER_ROLE.ADMIN) {
      throw new ForbiddenError('Only admins can view system-wide audit logs')
    }

    const filterUserId = query.scope === 'all' ? undefined : requester.id
    const [rows, total_count] = await AuditRepository.findPaginated({
      userId: filterUserId,
      action: query.action,
      limit: query.limit,
      offset: query.offset
    })

    return {
      entries: rows.map(toAuditLogView),
      limit: query.limit,
      offset: query.offset,
      total_count
    }
  }
}

export default AuditService
