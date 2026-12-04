import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm'

import { AlertState } from '@common/constants/alert.constant'

import { AlertRule } from './alert-rule.entity'
import { BaseEntity } from './base.entity'
import { Host } from './host.entity'
import { HttpMonitor } from './http-monitor.entity'
import { User } from './user.entity'

/**
 * Recorded alert transition (M05/M10). Starts in `firing` state (`resolvedAt = null`)
 * and transitions to `resolved` once the underlying condition recovers.
 */
@Entity('alert_events')
@Index('IDX_alert_events_user_started_at', ['userId', 'startedAt'])
@Index('IDX_alert_events_rule_host_state', ['ruleId', 'hostId', 'state'])
export class AlertEvent extends BaseEntity {
  @ManyToOne(() => AlertRule, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'rule_id' })
  rule: AlertRule | null

  @Column({ type: 'uuid', nullable: true })
  ruleId: string | null

  @ManyToOne(() => Host, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'host_id' })
  host: Host | null

  @Column({ type: 'uuid', nullable: true })
  hostId: string | null

  @ManyToOne(() => HttpMonitor, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'http_monitor_id' })
  httpMonitor: HttpMonitor | null

  @Column({ type: 'uuid', nullable: true })
  httpMonitorId: string | null

  @Column({ type: 'varchar', length: 255 })
  hostLabel: string

  @Column({ type: 'varchar', length: 32 })
  metric: string

  @Column({ type: 'enum', enum: AlertState })
  state: AlertState

  @Column({ type: 'real' })
  value: number

  @Column({ type: 'real' })
  threshold: number

  @Column({ type: 'timestamp' })
  startedAt: Date

  @Column({ type: 'timestamp', nullable: true })
  resolvedAt: Date | null

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User

  @Column({ type: 'uuid' })
  userId: string
}
