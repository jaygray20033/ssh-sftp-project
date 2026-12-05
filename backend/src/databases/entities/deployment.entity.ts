import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany } from 'typeorm'

import { DeploymentStatus, DeploymentTrigger } from '@common/constants/deploy.constant'

import { BaseEntity } from './base.entity'
import { DeploymentStep } from './deployment-step.entity'
import { Project } from './project.entity'
import { User } from './user.entity'

/**
 * One deployment execution of a `Project` (D01/D03/D04/D06).
 */
@Entity('deployments')
@Index('IDX_deployments_project_started_at', ['projectId', 'startedAt'])
@Index('IDX_deployments_user_id', ['userId'])
export class Deployment extends BaseEntity {
  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  project: Project

  @Column({ type: 'uuid' })
  projectId: string

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User

  @Column({ type: 'uuid' })
  userId: string

  @Column({ type: 'enum', enum: DeploymentStatus })
  status: DeploymentStatus

  @Column({ type: 'varchar', length: 64, nullable: true })
  commitSha: string | null

  @Column({ type: 'varchar', length: 64, nullable: true })
  releaseName: string | null

  @Column({ type: 'boolean', default: false })
  isRollback: boolean

  @Column({ type: 'enum', enum: DeploymentTrigger })
  triggeredBy: DeploymentTrigger

  @Column({ type: 'timestamp' })
  startedAt: Date

  @Column({ type: 'timestamp', nullable: true })
  finishedAt: Date | null

  @Column({ type: 'text', nullable: true })
  logExcerpt: string | null

  @OneToMany(() => DeploymentStep, (step) => step.deployment)
  steps: DeploymentStep[]
}
