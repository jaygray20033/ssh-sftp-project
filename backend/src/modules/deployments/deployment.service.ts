import { DeploymentStatus } from '@common/constants/deploy.constant'
import { BadRequestError, NotFoundError } from '@common/errors'
import { Paginated } from '@common/types'

import { recordAudit } from '@modules/audit/audit.bus'
import TicketService from '@modules/terminal/ticket.service'

import DeployLogHub, { truncateLogExcerpt } from './deploy-log.hub'
import DeployRunner from './deploy.runner'
import DeploymentStepRepository from './deployment-step.repository'
import { DeploymentResponse, toDeploymentResponse } from './deployment.mapper'
import DeploymentRepository from './deployment.repository'

class DeploymentService {
  static async getDeploymentById(id: string, userId: string): Promise<DeploymentResponse> {
    const deployment = await DeploymentRepository.findByIdAndUserId(id, userId)
    if (!deployment) throw new NotFoundError('Deployment not found')

    const steps = await DeploymentStepRepository.findByDeploymentId(id)
    // If still running, include live log snapshot so REST polling / initial page render also sees progress.
    const liveLog =
      deployment.status === DeploymentStatus.RUNNING
        ? DeployLogHub.getExcerptSnapshot(id) || deployment.logExcerpt
        : deployment.logExcerpt

    return toDeploymentResponse({ ...deployment, logExcerpt: liveLog }, { includeLog: true, steps })
  }

  static async listForProject(
    projectId: string,
    userId: string,
    limit = 20,
    offset = 0
  ): Promise<Paginated<DeploymentResponse>> {
    const [rows, total_count] = await DeploymentRepository.findByProjectIdAndUserId(projectId, userId, limit, offset)
    return {
      entries: rows.map((row) => toDeploymentResponse(row)),
      limit,
      offset,
      total_count
    }
  }

  static async cancelDeployment(id: string, userId: string): Promise<DeploymentResponse> {
    const deployment = await DeploymentRepository.findByIdAndUserId(id, userId)
    if (!deployment) throw new NotFoundError('Deployment not found')

    if (deployment.status !== DeploymentStatus.RUNNING && deployment.status !== DeploymentStatus.QUEUED) {
      throw new BadRequestError(`Cannot cancel a deployment with status "${deployment.status}"`)
    }

    const signalled = DeployRunner.cancelDeployment(id)
    if (!signalled) {
      // Fallback if process lost the in-memory handle
      const finishedAt = new Date()
      await DeploymentStepRepository.cancelPendingForDeployment(id)
      const logExcerpt = truncateLogExcerpt(`${deployment.logExcerpt ?? ''}\n[ShellDeck] Deployment cancelled.\n`)
      await DeploymentRepository.update(id, {
        status: DeploymentStatus.CANCELLED,
        finishedAt,
        logExcerpt
      })
    } else {
      // Brief pause so abort handler can persist cancelled state
      await new Promise((r) => setTimeout(r, 40))
    }

    await recordAudit({
      userId,
      action: 'deploy.cancel',
      targetType: 'deployment',
      targetId: deployment.id,
      metadata: { projectId: deployment.projectId }
    })

    return this.getDeploymentById(id, userId)
  }

  static async issueLogTicket(id: string, userId: string): Promise<{ ticket: string }> {
    const deployment = await DeploymentRepository.findByIdAndUserId(id, userId)
    if (!deployment) throw new NotFoundError('Deployment not found')
    return { ticket: TicketService.issueDeployLogTicket(userId, id) }
  }
}

export default DeploymentService
