import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm'

import { DeploymentStepStatus } from '@common/constants/deploy.constant'

import { BaseEntity } from './base.entity'
import { Deployment } from './deployment.entity'

/**
 * Individual stage inside a `Deployment` pipeline (D01/D03).
 */
@Entity('deployment_steps')
@Index('IDX_deployment_steps_deployment_order', ['deploymentId', 'order'])
export class DeploymentStep extends BaseEntity {
  @ManyToOne(() => Deployment, (deployment) => deployment.steps, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'deployment_id' })
  deployment: Deployment

  @Column({ type: 'uuid' })
  deploymentId: string

  @Column({ type: 'varchar', length: 64 })
  name: string

  @Column({ type: 'enum', enum: DeploymentStepStatus })
  status: DeploymentStepStatus

  @Column({ type: 'int', nullable: true })
  exitCode: number | null

  @Column({ type: 'int', nullable: true })
  durationMs: number | null

  @Column({ type: 'int' })
  order: number
}
