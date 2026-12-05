import { Router } from 'express'
import { z } from 'zod/v4'

import { sshTestRateLimiterMiddleware, validateBody, validateParam, validateQuery } from '@common/middlewares'

import {
  CreateProjectBodySchema,
  ListProjectsQuerySchema,
  RollbackProjectBodySchema,
  UpdateProjectBodySchema
} from './dto'
import ProjectController from './project.controller'

const idParamSchema = z.object({ id: z.uuid() })
const router = Router()

router.get('/presets', ProjectController.getPresets)
router.get('/', validateQuery(ListProjectsQuerySchema), ProjectController.getProjects)
router.get('/:id', validateParam(idParamSchema), ProjectController.getProjectById)
router.post('/', validateBody(CreateProjectBodySchema), ProjectController.createProject)
router.patch(
  '/:id',
  validateParam(idParamSchema),
  validateBody(UpdateProjectBodySchema),
  ProjectController.updateProject
)
router.delete('/:id', validateParam(idParamSchema), ProjectController.deleteProject)

router.get('/:id/deployments', validateParam(idParamSchema), ProjectController.listDeployments)
router.post('/:id/deploy', sshTestRateLimiterMiddleware, validateParam(idParamSchema), ProjectController.triggerDeploy)
router.post(
  '/:id/rollback',
  sshTestRateLimiterMiddleware,
  validateParam(idParamSchema),
  validateBody(RollbackProjectBodySchema),
  ProjectController.triggerRollback
)
router.post(
  '/:id/deploy-key',
  sshTestRateLimiterMiddleware,
  validateParam(idParamSchema),
  ProjectController.generateDeployKey
)
router.post(
  '/:id/check-repo',
  sshTestRateLimiterMiddleware,
  validateParam(idParamSchema),
  ProjectController.checkRepoAccess
)

export default router
