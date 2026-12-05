import { DeploymentTrigger } from '@common/constants/deploy.constant'
import { ConflictError, NotFoundError } from '@common/errors'
import { CryptoService } from '@common/services'
import { Paginated } from '@common/types'
import { assertSafeHttpUrl } from '@common/utils/safe-http'

import { recordAudit } from '@modules/audit/audit.bus'
import DeployRunner from '@modules/deployments/deploy.runner'
import { DeploymentResponse, toDeploymentResponse } from '@modules/deployments/deployment.mapper'
import DeploymentRepository from '@modules/deployments/deployment.repository'
import DeploymentService from '@modules/deployments/deployment.service'
import HostService from '@modules/hosts/host.service'

import type { Project } from '@entities/project.entity'

import DeployKeyService, { CheckRepoAccessResult } from './deploy-key.service'
import { CreateProjectBody, ListProjectsQuery, RollbackProjectBody, UpdateProjectBody } from './dto'
import { decryptProjectEnv, ProjectResponse, toProjectResponse } from './project.mapper'
import { getPresetDefinition, PresetDefinition, PROJECT_PRESETS } from './project.presets'
import ProjectRepository from './project.repository'

class ProjectService {
  static getPresets(): readonly PresetDefinition[] {
    return PROJECT_PRESETS
  }

  static async getProjects(userId: string, query: ListProjectsQuery): Promise<Paginated<ProjectResponse>> {
    const [projects, total_count] = await ProjectRepository.findAllByUserId(userId, query)
    const latestMap = await DeploymentRepository.findLatestByProjectIds(projects.map((p) => p.id))

    return {
      entries: projects.map((p) => toProjectResponse(p, latestMap.get(p.id) ?? null)),
      limit: query.limit,
      offset: query.offset,
      total_count
    }
  }

  static async getProjectById(id: string, userId: string): Promise<ProjectResponse> {
    const project = await this.getOwnedProject(id, userId)
    const latestMap = await DeploymentRepository.findLatestByProjectIds([project.id])
    return toProjectResponse(project, latestMap.get(project.id) ?? null)
  }

  static async createProject(dto: CreateProjectBody, userId: string): Promise<ProjectResponse> {
    await this.assertNameAvailable(userId, dto.name)
    await HostService.getOwnedHost(dto.hostId, userId)
    if (dto.healthCheckUrl) {
      await assertSafeHttpUrl(dto.healthCheckUrl)
    }

    const presetDef = getPresetDefinition(dto.preset)
    const envEntries = dto.env ? Object.fromEntries(Object.entries(dto.env).filter(([, val]) => val !== '')) : {}
    const encryptedEnv = Object.keys(envEntries).length > 0 ? CryptoService.encrypt(JSON.stringify(envEntries)) : null

    const encryptedWebhookSecret = dto.webhookSecret?.trim() ? CryptoService.encrypt(dto.webhookSecret.trim()) : null

    const project = await ProjectRepository.create({
      name: dto.name,
      hostId: dto.hostId,
      repoUrl: dto.repoUrl,
      branch: dto.branch,
      deployPath: dto.deployPath,
      preset: dto.preset,
      installCommand: dto.installCommand ?? presetDef.installCommand,
      buildCommand: dto.buildCommand ?? presetDef.buildCommand,
      startCommand: dto.startCommand ?? presetDef.startCommand,
      healthCheckUrl: dto.healthCheckUrl ?? null,
      healthCheckRetries: dto.healthCheckRetries,
      autoRollback: dto.autoRollback,
      keepReleases: dto.keepReleases,
      webhookSecret: encryptedWebhookSecret,
      encryptedEnv,
      deployKeyPublic: null,
      currentRelease: null,
      userId
    })

    await recordAudit({
      userId,
      action: 'project.create',
      targetType: 'project',
      targetId: project.id,
      targetLabel: project.name,
      metadata: {
        hostId: project.hostId,
        preset: project.preset,
        envKeyCount: Object.keys(envEntries).length
      }
    })

    return toProjectResponse(project, null)
  }

  static async updateProject(id: string, userId: string, dto: UpdateProjectBody): Promise<ProjectResponse> {
    const current = await this.getOwnedProject(id, userId)

    if (dto.name !== undefined && dto.name !== current.name) {
      await this.assertNameAvailable(userId, dto.name)
    }
    if (dto.hostId !== undefined && dto.hostId !== current.hostId) {
      await HostService.getOwnedHost(dto.hostId, userId)
    }
    if (dto.healthCheckUrl) {
      await assertSafeHttpUrl(dto.healthCheckUrl)
    }

    const data: Partial<Project> = {}
    if (dto.name !== undefined) data.name = dto.name
    if (dto.hostId !== undefined) data.hostId = dto.hostId
    if (dto.repoUrl !== undefined) data.repoUrl = dto.repoUrl
    if (dto.branch !== undefined) data.branch = dto.branch
    if (dto.deployPath !== undefined) data.deployPath = dto.deployPath
    if (dto.preset !== undefined) data.preset = dto.preset
    if (dto.installCommand !== undefined) data.installCommand = dto.installCommand
    if (dto.buildCommand !== undefined) data.buildCommand = dto.buildCommand
    if (dto.startCommand !== undefined) data.startCommand = dto.startCommand
    if (dto.healthCheckUrl !== undefined) data.healthCheckUrl = dto.healthCheckUrl
    if (dto.healthCheckRetries !== undefined) data.healthCheckRetries = dto.healthCheckRetries
    if (dto.autoRollback !== undefined) data.autoRollback = dto.autoRollback
    if (dto.keepReleases !== undefined) data.keepReleases = dto.keepReleases

    if (dto.webhookSecret === null) {
      data.webhookSecret = null
    } else if (dto.webhookSecret && dto.webhookSecret.trim()) {
      data.webhookSecret = CryptoService.encrypt(dto.webhookSecret.trim())
    }

    // Merge env: "" preserves stored encrypted value; null deletes the key; non-empty updates/adds.
    if (dto.env !== undefined) {
      const merged = { ...decryptProjectEnv(current) }
      for (const [key, val] of Object.entries(dto.env)) {
        if (val === null) {
          delete merged[key]
        } else if (val !== '') {
          merged[key] = val
        }
      }
      data.encryptedEnv = Object.keys(merged).length > 0 ? CryptoService.encrypt(JSON.stringify(merged)) : null
    }

    // Switching target host invalidates the old host-resident deploy key reference
    if (dto.hostId !== undefined && dto.hostId !== current.hostId) {
      data.deployKeyPublic = null
      data.currentRelease = null
    }

    if (Object.keys(data).length > 0) {
      await ProjectRepository.update(id, userId, data)
    }

    if (dto.env !== undefined || dto.webhookSecret !== undefined) {
      await recordAudit({
        userId,
        action: 'project.update_env',
        targetType: 'project',
        targetId: current.id,
        targetLabel: dto.name ?? current.name,
        metadata: {
          changedEnvKeys: dto.env ? Object.keys(dto.env) : [],
          webhookSecretChanged: dto.webhookSecret !== undefined
        }
      })
    }

    return this.getProjectById(id, userId)
  }

  static async deleteProject(id: string, userId: string): Promise<void> {
    const project = await this.getOwnedProject(id, userId)
    if (DeployRunner.isProjectRunning(project.id)) {
      throw new ConflictError('Cancel the running deployment before deleting this project')
    }
    await ProjectRepository.delete(id, userId)
    await recordAudit({
      userId,
      action: 'project.delete',
      targetType: 'project',
      targetId: project.id,
      targetLabel: project.name
    })
  }

  static async triggerDeploy(id: string, userId: string): Promise<DeploymentResponse> {
    const project = await this.getOwnedProject(id, userId)
    const host = await HostService.getOwnedHost(project.hostId, userId)
    const { deployment, completion } = await DeployRunner.startDeployment(project, host, DeploymentTrigger.MANUAL)
    // Run asynchronously in background; errors are captured inside executeDeployPipeline
    void completion.catch(() => {})
    await recordAudit({
      userId,
      action: 'deploy.trigger',
      targetType: 'deployment',
      targetId: deployment.id,
      targetLabel: project.name,
      metadata: { projectId: project.id, branch: project.branch }
    })
    return DeploymentService.getDeploymentById(deployment.id, userId)
  }

  static async triggerRollback(id: string, userId: string, dto: RollbackProjectBody): Promise<DeploymentResponse> {
    const project = await this.getOwnedProject(id, userId)
    const host = await HostService.getOwnedHost(project.hostId, userId)
    const { deployment, completion } = await DeployRunner.startRollback(project, host, dto.targetRelease)
    void completion.catch(() => {})
    await recordAudit({
      userId,
      action: 'deploy.rollback',
      targetType: 'deployment',
      targetId: deployment.id,
      targetLabel: project.name,
      metadata: { projectId: project.id, targetRelease: dto.targetRelease ?? 'previous' }
    })
    return toDeploymentResponse(deployment)
  }

  static async listDeployments(
    id: string,
    userId: string,
    limit = 20,
    offset = 0
  ): Promise<Paginated<DeploymentResponse>> {
    await this.getOwnedProject(id, userId)
    return DeploymentService.listForProject(id, userId, limit, offset)
  }

  static async generateDeployKey(id: string, userId: string): Promise<{ publicKey: string }> {
    const project = await this.getOwnedProject(id, userId)
    const host = await HostService.getOwnedHost(project.hostId, userId)
    const publicKey = await DeployKeyService.generateOnHost(project, host)
    await ProjectRepository.update(project.id, userId, { deployKeyPublic: publicKey })
    return { publicKey }
  }

  static async checkRepoAccess(id: string, userId: string): Promise<CheckRepoAccessResult> {
    const project = await this.getOwnedProject(id, userId)
    const host = await HostService.getOwnedHost(project.hostId, userId)
    return DeployKeyService.checkRepoAccess(project, host)
  }

  static async getOwnedProject(id: string, userId: string): Promise<Project> {
    const project = await ProjectRepository.findByIdAndUserId(id, userId)
    if (!project) throw new NotFoundError('Project not found')
    return project
  }

  private static async assertNameAvailable(userId: string, name: string): Promise<void> {
    const existing = await ProjectRepository.findByUserIdAndName(userId, name)
    if (existing) throw new ConflictError('A project with this name already exists')
  }
}

export default ProjectService
