import { Exclude } from 'class-transformer'
import { Column, Entity, JoinColumn, ManyToOne, Unique } from 'typeorm'

import { AI_PROVIDERS, type AiProvider } from '@common/constants/generator.constant'

import { BaseEntity } from './base.entity'
import { User } from './user.entity'

/**
 * Per-user integration settings for the CI/CD Generator:
 * - Encrypted GitHub OAuth token for opening `shelldeck/ci-setup` PRs (C06).
 * - Optional Bring-Your-Own-Key (BYOK) AI configuration, disabled by default (C07).
 * Secret columns are encrypted with AES-256-GCM (`CryptoService`) and never exposed via API.
 */
@Entity('generator_integrations')
@Unique('UQ_generator_integrations_user_id', ['userId'])
export class GeneratorIntegration extends BaseEntity {
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User

  @Column({ type: 'uuid' })
  userId: string

  @Exclude({ toPlainOnly: true })
  @Column({ type: 'text', nullable: true })
  githubEncryptedToken: string | null

  @Column({ type: 'varchar', length: 120, nullable: true })
  githubUsername: string | null

  @Column({ type: 'varchar', length: 255, nullable: true })
  githubScopes: string | null

  @Column({ type: 'timestamp', nullable: true })
  githubConnectedAt: Date | null

  @Column({ type: 'boolean', default: false })
  aiEnabled: boolean

  @Column({ type: 'enum', enum: AI_PROVIDERS, default: 'openai' })
  aiProvider: AiProvider

  @Column({ type: 'varchar', length: 100, nullable: true })
  aiModel: string | null

  @Exclude({ toPlainOnly: true })
  @Column({ type: 'text', nullable: true })
  aiEncryptedApiKey: string | null
}
