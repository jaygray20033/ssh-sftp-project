import logger from '@common/config/logger'
import type { AuditAction, AuditTargetType } from '@common/constants/audit.constant'

export interface AuditEventPayload {
  userId: string | null
  actorEmail?: string | null
  action: AuditAction
  targetType: AuditTargetType
  targetId?: string | null
  targetLabel?: string | null
  metadata?: Record<string, unknown> | null
  ipAddress?: string | null
}

export type AuditSink = (event: AuditEventPayload) => Promise<void>

let registeredSink: AuditSink | null = null

export const registerAuditSink = (sink: AuditSink | null): void => {
  registeredSink = sink
}

/**
 * Decoupled audit event emitter (X02):
 * Pure TypeScript module with zero entity/repository imports so calling services
 * remain unit-testable without triggering TypeORM decorator evaluation.
 * Failures inside the sink are logged and never break the main business action.
 */
export const recordAudit = async (event: AuditEventPayload): Promise<void> => {
  if (!registeredSink) return
  try {
    await registeredSink(event)
  } catch (err) {
    logger.warn(
      { action: event.action, targetType: event.targetType, err: err instanceof Error ? err.message : 'unknown' },
      'Failed to persist audit log entry'
    )
  }
}
