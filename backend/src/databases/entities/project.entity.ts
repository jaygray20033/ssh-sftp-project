import { Column, Entity, Index, JoinColumn, ManyToOne, Unique } from 'typeorm'

import { ProjectPreset } from '@common/constants/deploy.constant'

import { BaseEntity } from './base.entity'
import { Host } from './host.entity'
import { User } from './user.entity'

/**
 * Deployable web project bound to an SSH host (D01).
 * `webhookSecret` and `encryptedEnv` are encrypted with AES-256-GCM (`CryptoService`)
 * and must never be serialized to API responses.
 */
@Entity('projects')
@Unique('UQ_projects_user_name', ['userId', 'name'])
@Index('IDX_projects_user_id', ['userId'])
@Index('IDX_projects_host_id', ['hostId'])
export class Project extends BaseEntity {
  @Column({ type: 'varchar', length: 100 })
  name: string

  @ManyToOne(() => Host, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'host_id' })
  host: Host

  @Column({ type: 'uuid' })
  hostId: string

  @Column({ type: 'varchar', length: 512 })
  repoUrl: string

  @Column({ type: 'varchar', length: 128, default: 'main' })
  branch: string

  @Column({ type: 'varchar', length: 512 })
  deployPath: string

  @Column({ type: 'enum', enum: ProjectPreset })
  preset: ProjectPreset

  @Column({ type: 'varchar', length: 1000, default: '' })
  installCommand: string

  @Column({ type: 'varchar', length: 1000, default: '' })
  buildCommand: string

  @Column({ type: 'varchar', length: 1000, default: '' })
  startCommand: string

  @Column({ type: 'varchar', length: 2048, nullable: true })
  healthCheckUrl: string | null

  @Column({ type: 'int', default: 5 })
  healthCheckRetries: number

  @Column({ type: 'boolean', default: true })
  autoRollback: boolean

  @Column({ type: 'int', default: 5 })
  keepReleases: number

  // AES-256-GCM encrypted GitHub webhook HMAC secret (`v1:...`). Never returned via API.
  @Column({ type: 'text', nullable: true })
  webhookSecret: string | null

  // AES-256-GCM encrypted JSON object of KEY->VALUE pairs (`v1:...`). Never returned via API.
  @Column({ type: 'text', nullable: true })
  encryptedEnv: string | null

  // Public SSH key (`ssh-ed25519 ...`) generated on the target host (D08). Private key never leaves the host.
  @Column({ type: 'text', nullable: true })
  deployKeyPublic: string | null

  @Column({ type: 'varchar', length: 64, nullable: true })
  currentRelease: string | null

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User

  @Column({ type: 'uuid' })
  userId: string
}
