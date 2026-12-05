import { DeploymentStatus, DeploymentTrigger, ProjectPreset } from '@common/constants/deploy.constant'
import { CryptoService } from '@common/services'

import type { Deployment } from '@entities/deployment.entity'
import type { Project } from '@entities/project.entity'

export interface ProjectLatestDeploymentSummary {
  id: string
  status: DeploymentStatus
  commitSha: string | null
  releaseName: string | null
  isRollback: boolean
  triggeredBy: DeploymentTrigger
  startedAt: Date
  finishedAt: Date | null
}

export interface ProjectResponse {
  id: string
  name: string
  hostId: string
  repoUrl: string
  branch: string
  deployPath: string
  preset: ProjectPreset
  installCommand: string
  buildCommand: string
  startCommand: string
  healthCheckUrl: string | null
  healthCheckRetries: number
  autoRollback: boolean
  keepReleases: number
  hasEnv: boolean
  envKeys: string[]
  hasWebhookSecret: boolean
  deployKeyPublic: string | null
  currentRelease: string | null
  latestDeployment: ProjectLatestDeploymentSummary | null
  createdAt: Date
  updatedAt: Date
}

export const decryptProjectEnv = (project: Project): Record<string, string> => {
  if (!project.encryptedEnv) return {}
  const parsed = JSON.parse(CryptoService.decrypt(project.encryptedEnv)) as Record<string, string>
  return parsed && typeof parsed === 'object' ? parsed : {}
}

export const toProjectResponse = (project: Project, latestDeployment: Deployment | null = null): ProjectResponse => {
  const envMap = decryptProjectEnv(project)
  const envKeys = Object.keys(envMap).sort()

  return {
    id: project.id,
    name: project.name,
    hostId: project.hostId,
    repoUrl: project.repoUrl,
    branch: project.branch,
    deployPath: project.deployPath,
    preset: project.preset,
    installCommand: project.installCommand,
    buildCommand: project.buildCommand,
    startCommand: project.startCommand,
    healthCheckUrl: project.healthCheckUrl,
    healthCheckRetries: project.healthCheckRetries,
    autoRollback: project.autoRollback,
    keepReleases: project.keepReleases,
    hasEnv: envKeys.length > 0,
    envKeys,
    hasWebhookSecret: Boolean(project.webhookSecret),
    deployKeyPublic: project.deployKeyPublic,
    currentRelease: project.currentRelease,
    latestDeployment: latestDeployment
      ? {
          id: latestDeployment.id,
          status: latestDeployment.status,
          commitSha: latestDeployment.commitSha,
          releaseName: latestDeployment.releaseName,
          isRollback: latestDeployment.isRollback,
          triggeredBy: latestDeployment.triggeredBy,
          startedAt: latestDeployment.startedAt,
          finishedAt: latestDeployment.finishedAt
        }
      : null,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt
  }
}
