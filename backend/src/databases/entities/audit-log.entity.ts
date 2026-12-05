import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm'

import type { AuditAction, AuditTargetType } from '@common/constants/audit.constant'

import { BaseEntity } from './base.entity'
import { User } from './user.entity'

/**
 * Immutable audit trail of sensitive operational actions (X02).
 * Never store plaintext secrets, tokens, or SSH credentials in `metadata`.
 */
@Entity('audit_logs')
@Index('IDX_audit_logs_user_created_at', ['userId', 'createdAt'])
@Index('IDX_audit_logs_created_at', ['createdAt'])
export class AuditLog extends BaseEntity {
  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'user_id' })
  user?: User | null

  @Column({ type: 'uuid', nullable: true })
  userId: string | null

  @Column({ type: 'varchar', length: 255, nullable: true })
  actorEmail: string | null

  @Column({ type: 'varchar', length: 64 })
  action: AuditAction

  @Column({ type: 'varchar', length: 64 })
  targetType: AuditTargetType

  @Column({ type: 'varchar', length: 128, nullable: true })
  targetId: string | null

  @Column({ type: 'varchar', length: 255, nullable: true })
  targetLabel: string | null

  @Column({ type: 'jsonb', nullable: true })
  metadata: Record<string, unknown> | null

  @Column({ type: 'varchar', length: 64, nullable: true })
  ipAddress: string | null
}
