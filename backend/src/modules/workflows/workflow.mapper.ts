import type { WorkflowRunStatus, WorkflowSourceType } from '@common/constants/workflow.constant'
import { CryptoService } from '@common/services'

import type { AutomationWorkflowRun, WorkflowStageSnapshot } from '@entities/automation-workflow-run.entity'
import type { AutomationWorkflow } from '@entities/automation-workflow.entity'

export interface WorkflowView {
  id: string
  name: string
  hostId: string
  projectId: string | null
  httpMonitorId: string | null
  sourceType: WorkflowSourceType
  repoUrl: string | null
  branch: string
  deployPath: string
  frontendDeployPath: string | null
  domain: string | null
  appPort: number | null
  hasEnv: boolean
  envKeys: string[]
  enableProvision: boolean
  enableStackDetection: boolean
  enableCicdGenerator: boolean
  openGithubPr: boolean
  enableDeploy: boolean
  enableNginxProxy: boolean
  enableSslCertbot: boolean
  certbotEmail: string | null
  enableMonitoring: boolean
  notifyOnFinish: boolean
  hasUploadedArchive: boolean
  lastRunStatus: WorkflowRunStatus
  lastRunAt: string | null
  createdAt: string
  updatedAt: string
}

export interface WorkflowRunView {
  id: string
  workflowId: string
  deploymentId: string | null
  status: 'running' | 'success' | 'failed'
  triggeredBy: 'manual' | 'upload' | 'rerun'
  detectedStack: Record<string, unknown> | null
  generatedCicd: Record<string, unknown> | null
  prUrl: string | null
  steps: WorkflowStageSnapshot[]
  startedAt: string
  finishedAt: string | null
}

export const decryptWorkflowEnv = (workflow: AutomationWorkflow): Record<string, string> => {
  if (!workflow.encryptedEnv) return {}
  try {
    const parsed: unknown = JSON.parse(CryptoService.decrypt(workflow.encryptedEnv))
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, string>
    }
    return {}
  } catch {
    return {}
  }
}

export const toWorkflowView = (wf: AutomationWorkflow): WorkflowView => {
  const envMap = decryptWorkflowEnv(wf)
  const envKeys = Object.keys(envMap).sort()

  return {
    id: wf.id,
    name: wf.name,
    hostId: wf.hostId,
    projectId: wf.projectId,
    httpMonitorId: wf.httpMonitorId,
    sourceType: wf.sourceType,
    repoUrl: wf.repoUrl,
    branch: wf.branch,
    deployPath: wf.deployPath,
    frontendDeployPath: wf.frontendDeployPath ?? null,
    domain: wf.domain,
    appPort: wf.appPort,
    hasEnv: envKeys.length > 0,
    envKeys,
    enableProvision: wf.enableProvision,
    enableStackDetection: wf.enableStackDetection,
    enableCicdGenerator: wf.enableCicdGenerator,
    openGithubPr: wf.openGithubPr,
    enableDeploy: wf.enableDeploy,
    enableNginxProxy: wf.enableNginxProxy,
    enableSslCertbot: wf.enableSslCertbot,
    certbotEmail: wf.certbotEmail,
    enableMonitoring: wf.enableMonitoring,
    notifyOnFinish: wf.notifyOnFinish,
    hasUploadedArchive: wf.hasUploadedArchive,
    lastRunStatus: wf.lastRunStatus,
    lastRunAt: wf.lastRunAt ? wf.lastRunAt.toISOString() : null,
    createdAt: wf.createdAt.toISOString(),
    updatedAt: wf.updatedAt.toISOString()
  }
}

export const toWorkflowRunView = (run: AutomationWorkflowRun): WorkflowRunView => ({
  id: run.id,
  workflowId: run.workflowId,
  deploymentId: run.deploymentId,
  status: run.status,
  triggeredBy: run.triggeredBy,
  detectedStack: run.detectedStack,
  generatedCicd: run.generatedCicd,
  prUrl: run.prUrl,
  steps: run.steps,
  startedAt: run.startedAt.toISOString(),
  finishedAt: run.finishedAt ? run.finishedAt.toISOString() : null
})
