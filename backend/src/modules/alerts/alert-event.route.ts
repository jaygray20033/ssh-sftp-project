import { Router } from 'express'

import { validateQuery } from '@common/middlewares'

import AlertController from './alert.controller'
import { ListAlertEventsQuerySchema } from './dto'

const router = Router()

router.get('/', validateQuery(ListAlertEventsQuerySchema), AlertController.getEvents)

export default router
