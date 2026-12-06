import { Exclude } from 'class-transformer'
import { Column, Entity, Index, JoinColumn, ManyToOne, Unique } from 'typeorm'

import {
  WORKFLOW_RUN_STATUSES,
  WORKFLOW_SOURCE_TYPES,
  type WorkflowRunStatus,
  type WorkflowSourceType
} from '@common/constants/workflow.constant'

import { BaseEntity } from './base.entity'
import { Host } from './host.entity'
import { HttpMonitor } from './http-monitor.entity'
import { Project } from './project.entity'
import { User } from './user.entity'

/**
 * Reusable End-to-End PaaS Workflow Automation blueprint:
 * Orchestrates Source (Git or Uploaded ZIP) -> Provision -> Stack Detect -> CI/CD Generation ->
 * Production Release Deploy -> Nginx + SSL -> HTTP/Host Monitoring & Alert Notifications.
 */
@Entity('automation_workflows')
@Unique('UQ_automation_workflows_user_name', ['userId', 'name'])
@Index('IDX_automation_workflows_user_id', ['userId'])
export class AutomationWorkflow extends BaseEntity {
  @Column({ type: 'varchar', length: 100 })
  name: string

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User

  @Column({ type: 'uuid' })
  userId: string

  @ManyToOne(() => Host, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'host_id' })
  host: Host

  @Column({ type: 'uuid' })
  hostId: string

  @ManyToOne(() => Project, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'project_id' })
  project?: Project | null

  @Column({ type: 'uuid', nullable: true })
  projectId: string | null

  @ManyToOne(() => HttpMonitor, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'http_monitor_id' })
  httpMonitor?: HttpMonitor | null

  @Column({ type: 'uuid', nullable: true })
  httpMonitorId: string | null

  @Column({ type: 'enum', enum: WORKFLOW_SOURCE_TYPES, default: 'git' })
  sourceType: WorkflowSourceType

  @Column({ type: 'varchar', length: 512, nullable: true })
  repoUrl: string | null

  @Column({ type: 'varchar', length: 128, default: 'main' })
  branch: string

  @Column({ type: 'varchar', length: 512 })
  deployPath: string

  @Column({ type: 'varchar', length: 512, nullable: true })
  frontendDeployPath: string | null

  @Column({ type: 'varchar', length: 255, nullable: true })
  domain: string | null

  @Column({ type: 'int', nullable: true })
  appPort: number | null

  @Exclude({ toPlainOnly: true })
  @Column({ type: 'text', nullable: true })
  encryptedEnv: string | null

  @Column({ type: 'boolean', default: false })
  enableProvision: boolean

  @Column({ type: 'boolean', default: true })
  enableStackDetection: boolean

  @Column({ type: 'boolean', default: true })
  enableCicdGenerator: boolean

  @Column({ type: 'boolean', default: false })
  openGithubPr: boolean

  @Column({ type: 'boolean', default: true })
  enableDeploy: boolean

  @Column({ type: 'boolean', default: false })
  enableNginxProxy: boolean

  @Column({ type: 'boolean', default: false })
  enableSslCertbot: boolean

  @Column({ type: 'varchar', length: 255, nullable: true })
  certbotEmail: string | null

  @Column({ type: 'boolean', default: true })
  enableMonitoring: boolean

  @Column({ type: 'boolean', default: true })
  notifyOnFinish: boolean

  @Column({ type: 'boolean', default: false })
  hasUploadedArchive: boolean

  @Column({ type: 'enum', enum: WORKFLOW_RUN_STATUSES, default: 'idle' })
  lastRunStatus: WorkflowRunStatus

  @Column({ type: 'timestamp', nullable: true })
  lastRunAt: Date | null
}
