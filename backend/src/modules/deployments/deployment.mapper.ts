import { DeploymentStatus, DeploymentStepStatus, DeploymentTrigger } from '@common/constants/deploy.constant'

import type { DeploymentStep } from '@entities/deployment-step.entity'
import type { Deployment } from '@entities/deployment.entity'

export interface DeploymentStepResponse {
  id: string
  name: string
  status: DeploymentStepStatus
  exitCode: number | null
  durationMs: number | null
  order: number
}

export interface DeploymentResponse {
  id: string
  projectId: string
  status: DeploymentStatus
  commitSha: string | null
  releaseName: string | null
  isRollback: boolean
  triggeredBy: DeploymentTrigger
  startedAt: Date
  finishedAt: Date | null
  durationMs: number | null
  logExcerpt?: string | null
  steps?: DeploymentStepResponse[]
}

export const toDeploymentStepResponse = (step: DeploymentStep): DeploymentStepResponse => ({
  id: step.id,
  name: step.name,
  status: step.status,
  exitCode: step.exitCode,
  durationMs: step.durationMs,
  order: step.order
})

export const toDeploymentResponse = (
  deployment: Deployment,
  options: { includeLog?: boolean; steps?: DeploymentStep[] } = {}
): DeploymentResponse => {
  const durationMs = deployment.finishedAt
    ? Math.max(0, deployment.finishedAt.getTime() - deployment.startedAt.getTime())
    : null

  return {
    id: deployment.id,
    projectId: deployment.projectId,
    status: deployment.status,
    commitSha: deployment.commitSha,
    releaseName: deployment.releaseName,
    isRollback: deployment.isRollback,
    triggeredBy: deployment.triggeredBy,
    startedAt: deployment.startedAt,
    finishedAt: deployment.finishedAt,
    durationMs,
    ...(options.includeLog ? { logExcerpt: deployment.logExcerpt } : {}),
    ...(options.steps ? { steps: options.steps.map(toDeploymentStepResponse) } : {})
  }
}
