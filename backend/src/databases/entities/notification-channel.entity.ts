import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm'

import { NotificationChannelType } from '@common/constants/notification.constant'

import { BaseEntity } from './base.entity'
import { User } from './user.entity'

/**
 * Outbound alert notification channel (M06).
 * `encryptedConfig` stores AES-256-GCM encrypted JSON (`CryptoService`).
 * Secrets inside `encryptedConfig` (bot tokens, HMAC secrets) are never returned via API.
 */
@Entity('notification_channels')
@Index('IDX_notification_channels_user_id', ['userId'])
export class NotificationChannel extends BaseEntity {
  @Column({ type: 'varchar', length: 100 })
  name: string

  @Column({ type: 'enum', enum: NotificationChannelType })
  type: NotificationChannelType

  @Column({ type: 'text' })
  encryptedConfig: string

  @Column({ type: 'boolean', default: true })
  enabled: boolean

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User

  @Column({ type: 'uuid' })
  userId: string
}
