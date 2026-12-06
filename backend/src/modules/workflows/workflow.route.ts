import { Router } from 'express'

import { AuthMiddleware, validateBody } from '@common/middlewares'

import { CreateWorkflowBodySchema, UpdateWorkflowBodySchema } from './dto/workflow.dto'
import { workflowZipUploadMiddleware } from './workflow-upload.middleware'
import WorkflowController from './workflow.controller'

const router = Router()

router.get('/', WorkflowController.list)
router.get('/host-layout/:hostId', WorkflowController.inspectHostLayout)
router.get('/:id', WorkflowController.getDetail)
router.get('/:id/runs/:runId', WorkflowController.getRun)

router.post('/', AuthMiddleware.requireOperator, validateBody(CreateWorkflowBodySchema), WorkflowController.create)
router.patch('/:id', AuthMiddleware.requireOperator, validateBody(UpdateWorkflowBodySchema), WorkflowController.update)
router.delete('/:id', AuthMiddleware.requireOperator, WorkflowController.remove)

router.post('/:id/run', AuthMiddleware.requireOperator, WorkflowController.triggerRun)
router.post(
  '/:id/upload-run',
  AuthMiddleware.requireOperator,
  workflowZipUploadMiddleware,
  WorkflowController.uploadAndRun
)

export default router
