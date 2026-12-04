import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm'

import { BaseEntity } from './base.entity'
import { User } from './user.entity'

export type HttpMonitorStatus = 'up' | 'down' | 'unknown'

/**
 * Website HTTP availability, latency, and SSL certificate expiry monitor (M10).
 */
@Entity('http_monitors')
@Index('IDX_http_monitors_user_id', ['userId'])
export class HttpMonitor extends BaseEntity {
  @Column({ type: 'varchar', length: 100 })
  name: string

  @Column({ type: 'varchar', length: 2048 })
  url: string

  @Column({ type: 'int', default: 60 })
  intervalSec: number

  @Column({ type: 'int', default: 200 })
  expectedStatus: number

  @Column({ type: 'int', default: 5000 })
  timeoutMs: number

  @Column({ type: 'int', default: 2000 })
  slowThresholdMs: number

  @Column({ type: 'boolean', default: true })
  enabled: boolean

  @Column({ type: 'varchar', length: 16, default: 'unknown' })
  lastStatus: HttpMonitorStatus

  @Column({ type: 'int', nullable: true })
  statusCode: number | null

  @Column({ type: 'int', nullable: true })
  responseMs: number | null

  @Column({ type: 'timestamp', nullable: true })
  sslExpiresAt: Date | null

  @Column({ type: 'varchar', length: 500, nullable: true })
  lastError: string | null

  @Column({ type: 'timestamp', nullable: true })
  lastCheckedAt: Date | null

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User

  @Column({ type: 'uuid' })
  userId: string
}
