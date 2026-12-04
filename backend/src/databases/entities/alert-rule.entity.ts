import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm'

import { AlertMetric, AlertOperator } from '@common/constants/alert.constant'

import { BaseEntity } from './base.entity'
import { Host } from './host.entity'
import { User } from './user.entity'

/**
 * Threshold rule evaluated after each metric collection cycle (M05).
 * When `hostId` is null, the rule applies to every host owned by `userId`.
 */
@Entity('alert_rules')
@Index('IDX_alert_rules_user_id', ['userId'])
@Index('IDX_alert_rules_host_id', ['hostId'])
export class AlertRule extends BaseEntity {
  @Column({ type: 'varchar', length: 100 })
  name: string

  @ManyToOne(() => Host, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'host_id' })
  host: Host | null

  @Column({ type: 'uuid', nullable: true })
  hostId: string | null

  @Column({ type: 'enum', enum: AlertMetric })
  metric: AlertMetric

  @Column({ type: 'enum', enum: AlertOperator })
  operator: AlertOperator

  @Column({ type: 'real' })
  threshold: number

  @Column({ type: 'int', default: 0 })
  forSeconds: number

  @Column({ type: 'int', default: 300 })
  cooldownSec: number

  @Column({ type: 'boolean', default: true })
  enabled: boolean

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User

  @Column({ type: 'uuid' })
  userId: string
}
