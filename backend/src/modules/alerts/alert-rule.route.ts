import { Router } from 'express'
import { z } from 'zod/v4'

import { validateBody, validateParam, validateQuery } from '@common/middlewares'

import AlertController from './alert.controller'
import { CreateAlertRuleBodySchema, ListAlertRulesQuerySchema, UpdateAlertRuleBodySchema } from './dto'

const idParamSchema = z.object({ id: z.uuid() })
const router = Router()

router.get('/', validateQuery(ListAlertRulesQuerySchema), AlertController.getRules)
router.get('/:id', validateParam(idParamSchema), AlertController.getRuleById)
router.post('/', validateBody(CreateAlertRuleBodySchema), AlertController.createRule)
router.patch('/:id', validateParam(idParamSchema), validateBody(UpdateAlertRuleBodySchema), AlertController.updateRule)
router.delete('/:id', validateParam(idParamSchema), AlertController.deleteRule)

export default router
