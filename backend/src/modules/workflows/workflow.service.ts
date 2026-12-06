import { ConflictError, NotFoundError } from '@common/errors'
import { CryptoService } from '@common/services'

import { recordAudit } from '@modules/audit/audit.bus'
import HostService from '@modules/hosts/host.service'

import type { AutomationWorkflow } from '@entities/automation-workflow.entity'

import HostLayoutInspector, { type HostLayoutInspection } from './host-layout.inspector'
import WorkflowRunRepository from './workflow-run.repository'
import {
  decryptWorkflowEnv,
  toWorkflowRunView,
  toWorkflowView,
  type WorkflowRunView,
  type WorkflowView
} from './workflow.mapper'
import WorkflowOrchestrator from './workflow.orchestrator'
import WorkflowRepository from './workflow.repository'

import type { CreateWorkflowBody, UpdateWorkflowBody } from './dto/workflow.dto'

class WorkflowService {
  static async inspectHostLayout(userId: string, hostId: string): Promise<HostLayoutInspection> {
    return HostLayoutInspector.inspect(userId, hostId)
  }

  static async listWorkflows(userId: string): Promise<WorkflowView[]> {
    const rows = await WorkflowRepository.findAllByUserId(userId)
    return rows.map(toWorkflowView)
  }

  static async getWorkflowDetail(
    id: string,
    userId: string
  ): Promise<{ workflow: WorkflowView; runs: WorkflowRunView[] }> {
    const wf = await this.getOwnedWorkflow(id, userId)
    const [runs] = await WorkflowRunRepository.findByWorkflowId(wf.id, userId, 20, 0)
    return {
      workflow: toWorkflowView(wf),
      runs: runs.map(toWorkflowRunView)
    }
  }

  static async getRunById(workflowId: string, runId: string, userId: string): Promise<WorkflowRunView> {
    await this.getOwnedWorkflow(workflowId, userId)
    const run = await WorkflowRunRepository.findByIdAndUserId(runId, userId)
    if (!run || run.workflowId !== workflowId) {
      throw new NotFoundError('Workflow run not found')
    }
    return toWorkflowRunView(run)
  }

  static async createWorkflow(
    actor: { id: string; email: string },
    dto: CreateWorkflowBody,
    publicBaseUrl?: string,
    ipAddress?: string
  ): Promise<{ workflow: WorkflowView; initialRun: WorkflowRunView | null }> {
    const existingName = await WorkflowRepository.findByUserIdAndName(actor.id, dto.name)
    if (existingName) {
      throw new ConflictError('A workflow with this name already exists')
    }

    await HostService.getOwnedHost(dto.hostId, actor.id)

    const envEntries = dto.env ? Object.fromEntries(Object.entries(dto.env).filter(([, v]) => v !== '')) : {}
    const encryptedEnv = Object.keys(envEntries).length > 0 ? CryptoService.encrypt(JSON.stringify(envEntries)) : null

    const created = await WorkflowRepository.create({
      name: dto.name,
      userId: actor.id,
      hostId: dto.hostId,
      projectId: null,
      httpMonitorId: null,
      sourceType: dto.sourceType,
      repoUrl: dto.sourceType === 'git' ? (dto.repoUrl?.trim() ?? null) : null,
      branch: dto.branch,
      deployPath: dto.deployPath.replace(/\/+$/, ''),
      frontendDeployPath: dto.frontendDeployPath?.trim() ? dto.frontendDeployPath.trim().replace(/\/+$/, '') : null,
      domain: dto.domain?.trim() || null,
      appPort: dto.appPort ?? null,
      encryptedEnv,
      enableProvision: dto.enableProvision,
      enableStackDetection: dto.enableStackDetection,
      enableCicdGenerator: dto.enableCicdGenerator,
      openGithubPr: dto.openGithubPr,
      enableDeploy: dto.enableDeploy,
      enableNginxProxy: dto.enableNginxProxy || Boolean(dto.domain?.trim()),
      enableSslCertbot: dto.enableSslCertbot,
      certbotEmail: dto.certbotEmail?.trim() || null,
      enableMonitoring: dto.enableMonitoring,
      notifyOnFinish: dto.notifyOnFinish,
      hasUploadedArchive: false,
      lastRunStatus: 'idle',
      lastRunAt: null
    })

    await recordAudit({
      userId: actor.id,
      actorEmail: actor.email,
      action: 'workflow.create',
      targetType: 'workflow',
      targetId: created.id,
      targetLabel: created.name,
      metadata: { sourceType: created.sourceType, hostId: created.hostId },
      ipAddress
    })

    let initialRun: WorkflowRunView | null = null
    if (dto.autoRunNow && created.sourceType === 'git') {
      const { run, completion } = await WorkflowOrchestrator.startRun(actor, created, {
        triggeredBy: 'manual',
        publicBaseUrl,
        ipAddress
      })
      void completion.catch(() => {})
      initialRun = toWorkflowRunView(run)
    }

    const refreshed = (await WorkflowRepository.findByIdAndUserId(created.id, actor.id)) ?? created
    return {
      workflow: toWorkflowView(refreshed),
      initialRun
    }
  }

  static async updateWorkflow(id: string, userId: string, dto: UpdateWorkflowBody): Promise<WorkflowView> {
    const current = await this.getOwnedWorkflow(id, userId)

    if (dto.name !== undefined && dto.name !== current.name) {
      const clash = await WorkflowRepository.findByUserIdAndName(userId, dto.name)
      if (clash) throw new ConflictError('A workflow with this name already exists')
    }

    const patch: Partial<AutomationWorkflow> = {}
    if (dto.name !== undefined) patch.name = dto.name
    if (dto.repoUrl !== undefined) patch.repoUrl = dto.repoUrl?.trim() || null
    if (dto.branch !== undefined) patch.branch = dto.branch
    if (dto.frontendDeployPath !== undefined) {
      patch.frontendDeployPath = dto.frontendDeployPath?.trim()
        ? dto.frontendDeployPath.trim().replace(/\/+$/, '')
        : null
    }
    if (dto.domain !== undefined) patch.domain = dto.domain?.trim() || null
    if (dto.appPort !== undefined) patch.appPort = dto.appPort
    if (dto.enableProvision !== undefined) patch.enableProvision = dto.enableProvision
    if (dto.enableStackDetection !== undefined) patch.enableStackDetection = dto.enableStackDetection
    if (dto.enableCicdGenerator !== undefined) patch.enableCicdGenerator = dto.enableCicdGenerator
    if (dto.openGithubPr !== undefined) patch.openGithubPr = dto.openGithubPr
    if (dto.enableDeploy !== undefined) patch.enableDeploy = dto.enableDeploy
    if (dto.enableNginxProxy !== undefined) patch.enableNginxProxy = dto.enableNginxProxy
    if (dto.enableSslCertbot !== undefined) patch.enableSslCertbot = dto.enableSslCertbot
    if (dto.certbotEmail !== undefined) patch.certbotEmail = dto.certbotEmail?.trim() || null
    if (dto.enableMonitoring !== undefined) patch.enableMonitoring = dto.enableMonitoring
    if (dto.notifyOnFinish !== undefined) patch.notifyOnFinish = dto.notifyOnFinish

    if (dto.env !== undefined) {
      const merged = { ...decryptWorkflowEnv(current) }
      for (const [k, v] of Object.entries(dto.env)) {
        if (v === null) delete merged[k]
        else if (v !== '') merged[k] = v
      }
      patch.encryptedEnv = Object.keys(merged).length > 0 ? CryptoService.encrypt(JSON.stringify(merged)) : null
    }

    if (Object.keys(patch).length > 0) {
      await WorkflowRepository.update(id, userId, patch)
    }

    const updated = await this.getOwnedWorkflow(id, userId)
    return toWorkflowView(updated)
  }

  static async deleteWorkflow(actor: { id: string; email: string }, id: string, ipAddress?: string): Promise<void> {
    const wf = await this.getOwnedWorkflow(id, actor.id)
    if (WorkflowOrchestrator.isRunning(wf.id)) {
      throw new ConflictError('Cannot delete a workflow while a run is active')
    }
    await WorkflowRepository.delete(id, actor.id)
    await recordAudit({
      userId: actor.id,
      actorEmail: actor.email,
      action: 'workflow.delete',
      targetType: 'workflow',
      targetId: wf.id,
      targetLabel: wf.name,
      ipAddress
    })
  }

  static async triggerRun(
    actor: { id: string; email: string },
    id: string,
    options: { uploadedZipLocalPath?: string; publicBaseUrl?: string; ipAddress?: string }
  ): Promise<WorkflowRunView> {
    const wf = await this.getOwnedWorkflow(id, actor.id)
    const { run, completion } = await WorkflowOrchestrator.startRun(actor, wf, {
      triggeredBy: options.uploadedZipLocalPath ? 'upload' : 'rerun',
      uploadedZipLocalPath: options.uploadedZipLocalPath,
      publicBaseUrl: options.publicBaseUrl,
      ipAddress: options.ipAddress
    })
    void completion.catch(() => {})
    return toWorkflowRunView(run)
  }

  static async getOwnedWorkflow(id: string, userId: string): Promise<AutomationWorkflow> {
    const wf = await WorkflowRepository.findByIdAndUserId(id, userId)
    if (!wf) throw new NotFoundError('Workflow not found')
    return wf
  }
}

export default WorkflowService
