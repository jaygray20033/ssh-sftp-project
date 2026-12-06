import env from '@common/config/env'

import WorkflowService from './workflow.service'

import type { CreateWorkflowBody, UpdateWorkflowBody } from './dto/workflow.dto'
import type { Request, Response } from 'express'

const resolvePublicBaseUrl = (req: Request): string => {
  const hostHeader = req.get('host')
  return hostHeader ? `${req.protocol}://${hostHeader}` : env.CLIENT_URL
}

class WorkflowController {
  static async inspectHostLayout(req: Request, res: Response): Promise<void> {
    const layout = await WorkflowService.inspectHostLayout(req.user!.id, String(req.params.hostId))
    res.ok({ layout })
  }

  static async list(req: Request, res: Response): Promise<void> {
    const workflows = await WorkflowService.listWorkflows(req.user!.id)
    res.ok({ workflows })
  }

  static async getDetail(req: Request, res: Response): Promise<void> {
    const detail = await WorkflowService.getWorkflowDetail(String(req.params.id), req.user!.id)
    res.ok(detail)
  }

  static async getRun(req: Request, res: Response): Promise<void> {
    const run = await WorkflowService.getRunById(String(req.params.id), String(req.params.runId), req.user!.id)
    res.ok({ run })
  }

  static async create(req: Request, res: Response): Promise<void> {
    const result = await WorkflowService.createWorkflow(
      req.user!,
      req.body as CreateWorkflowBody,
      resolvePublicBaseUrl(req),
      req.ip
    )
    res.created(result, { message: 'Automation workflow created' })
  }

  static async update(req: Request, res: Response): Promise<void> {
    const workflow = await WorkflowService.updateWorkflow(
      String(req.params.id),
      req.user!.id,
      req.body as UpdateWorkflowBody
    )
    res.ok({ workflow }, { message: 'Workflow updated' })
  }

  static async remove(req: Request, res: Response): Promise<void> {
    await WorkflowService.deleteWorkflow(req.user!, String(req.params.id), req.ip)
    res.ok(null, { message: 'Workflow deleted' })
  }

  static async triggerRun(req: Request, res: Response): Promise<void> {
    const run = await WorkflowService.triggerRun(req.user!, String(req.params.id), {
      publicBaseUrl: resolvePublicBaseUrl(req),
      ipAddress: req.ip
    })
    res.created({ run }, { message: 'Workflow execution started' })
  }

  static async uploadAndRun(req: Request, res: Response): Promise<void> {
    const run = await WorkflowService.triggerRun(req.user!, String(req.params.id), {
      uploadedZipLocalPath: req.file!.path,
      publicBaseUrl: resolvePublicBaseUrl(req),
      ipAddress: req.ip
    })
    res.created({ run }, { message: 'Project archive uploaded; workflow execution started' })
  }
}

export default WorkflowController
