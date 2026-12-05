import { Router } from 'express'

import { AuthMiddleware, validateBody, validateQuery } from '@common/middlewares'

import {
  CreateSnippetBodySchema,
  ListSnippetsQuerySchema,
  RunSnippetMultiHostBodySchema,
  UpdateSnippetBodySchema
} from './dto'
import SnippetController from './snippet.controller'

const router = Router()

router.get('/', validateQuery(ListSnippetsQuerySchema), SnippetController.getSnippets)
router.get('/:id', SnippetController.getSnippetById)
router.post('/', AuthMiddleware.requireOperator, validateBody(CreateSnippetBodySchema), SnippetController.createSnippet)
router.post(
  '/:id/run',
  AuthMiddleware.requireOperator,
  validateBody(RunSnippetMultiHostBodySchema),
  SnippetController.runSnippetOnHosts
)
router.patch(
  '/:id',
  AuthMiddleware.requireOperator,
  validateBody(UpdateSnippetBodySchema),
  SnippetController.updateSnippet
)
router.delete('/:id', AuthMiddleware.requireOperator, SnippetController.deleteSnippet)

export default router
