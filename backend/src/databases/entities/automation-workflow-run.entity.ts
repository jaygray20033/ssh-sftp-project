import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm'

import type { WorkflowStageKey, WorkflowStageStatus } from '@common/constants/workflow.constant'

import { AutomationWorkflow } from './automation-workflow.entity'
import { BaseEntity } from './base.entity'
import { User } from './user.entity'

export interface WorkflowStageSnapshot {
  key: WorkflowStageKey
  title: string
  status: WorkflowStageStatus
  durationMs: number | null
  summary: string | null
  error?: string | null
}

@Entity('automation_workflow_runs')
@Index('IDX_automation_workflow_runs_workflow_started', ['workflowId', 'startedAt'])
export class AutomationWorkflowRun extends BaseEntity {
  @ManyToOne(() => AutomationWorkflow, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workflow_id' })
  workflow: AutomationWorkflow

  @Column({ type: 'uuid' })
  workflowId: string

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User

  @Column({ type: 'uuid' })
  userId: string

  @Column({ type: 'uuid', nullable: true })
  deploymentId: string | null

  @Column({ type: 'varchar', length: 24 })
  status: 'running' | 'success' | 'failed'

  @Column({ type: 'varchar', length: 24, default: 'manual' })
  triggeredBy: 'manual' | 'upload' | 'rerun'

  @Column({ type: 'jsonb', nullable: true })
  detectedStack: Record<string, unknown> | null

  @Column({ type: 'jsonb', nullable: true })
  generatedCicd: Record<string, unknown> | null

  @Column({ type: 'varchar', length: 512, nullable: true })
  prUrl: string | null

  @Column({ type: 'jsonb' })
  steps: WorkflowStageSnapshot[]

  @Column({ type: 'timestamp' })
  startedAt: Date

  @Column({ type: 'timestamp', nullable: true })
  finishedAt: Date | null
}
