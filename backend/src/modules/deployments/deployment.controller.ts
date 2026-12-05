import { Request, Response } from 'express'

import DeploymentService from './deployment.service'

class DeploymentController {
  static async getById(req: Request, res: Response) {
    const deployment = await DeploymentService.getDeploymentById(req.params.id as string, req.user!.id)
    return res.ok({ deployment }, { message: 'Deployment retrieved successfully' })
  }

  static async cancel(req: Request, res: Response) {
    const deployment = await DeploymentService.cancelDeployment(req.params.id as string, req.user!.id)
    return res.ok({ deployment }, { message: 'Deployment cancelled successfully' })
  }

  static async createLogTicket(req: Request, res: Response) {
    const result = await DeploymentService.issueLogTicket(req.params.id as string, req.user!.id)
    return res.created(result, { message: 'Deployment log ticket issued successfully' })
  }
}

export default DeploymentController
