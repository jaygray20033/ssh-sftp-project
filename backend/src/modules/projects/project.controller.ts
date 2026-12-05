import { Request, Response } from 'express'
import { z } from 'zod/v4'

import { CreateProjectBody, ListProjectsQuerySchema, RollbackProjectBody, UpdateProjectBody } from './dto'
import ProjectService from './project.service'

const paginationSchema = z.object({
  limit: z.coerce.number().int().positive().max(100).default(20),
  offset: z.coerce.number().int().nonnegative().default(0)
})

class ProjectController {
  static async getPresets(_req: Request, res: Response) {
    return res.ok({ presets: ProjectService.getPresets() }, { message: 'Project presets retrieved successfully' })
  }

  static async getProjects(req: Request, res: Response) {
    const query = ListProjectsQuerySchema.parse(req.query)
    const projects = await ProjectService.getProjects(req.user!.id, query)
    return res.ok({ projects }, { message: 'Projects retrieved successfully' })
  }

  static async getProjectById(req: Request, res: Response) {
    const project = await ProjectService.getProjectById(req.params.id as string, req.user!.id)
    return res.ok({ project }, { message: 'Project retrieved successfully' })
  }

  static async createProject(req: Request, res: Response) {
    const project = await ProjectService.createProject(req.body as CreateProjectBody, req.user!.id)
    return res.created({ project }, { message: 'Project created successfully' })
  }

  static async updateProject(req: Request, res: Response) {
    const project = await ProjectService.updateProject(
      req.params.id as string,
      req.user!.id,
      req.body as UpdateProjectBody
    )
    return res.ok({ project }, { message: 'Project updated successfully' })
  }

  static async deleteProject(req: Request, res: Response) {
    await ProjectService.deleteProject(req.params.id as string, req.user!.id)
    return res.ok(null, { message: 'Project deleted successfully' })
  }

  static async triggerDeploy(req: Request, res: Response) {
    const deployment = await ProjectService.triggerDeploy(req.params.id as string, req.user!.id)
    return res.created({ deployment }, { message: 'Deployment started successfully' })
  }

  static async triggerRollback(req: Request, res: Response) {
    const deployment = await ProjectService.triggerRollback(
      req.params.id as string,
      req.user!.id,
      (req.body ?? {}) as RollbackProjectBody
    )
    return res.created({ deployment }, { message: 'Rollback started successfully' })
  }

  static async listDeployments(req: Request, res: Response) {
    const { limit, offset } = paginationSchema.parse(req.query)
    const deployments = await ProjectService.listDeployments(req.params.id as string, req.user!.id, limit, offset)
    return res.ok({ deployments }, { message: 'Deployments retrieved successfully' })
  }

  static async generateDeployKey(req: Request, res: Response) {
    const result = await ProjectService.generateDeployKey(req.params.id as string, req.user!.id)
    return res.created(result, { message: 'Deploy key generated on target host successfully' })
  }

  static async checkRepoAccess(req: Request, res: Response) {
    const result = await ProjectService.checkRepoAccess(req.params.id as string, req.user!.id)
    return res.ok(result, { message: 'Repository access checked' })
  }
}

export default ProjectController
