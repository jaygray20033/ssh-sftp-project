import { Router } from 'express'

import { validateQuery } from '@common/middlewares'

import { MetricsRangeQuerySchema } from './dto'
import MetricsController from './metrics.controller'

// Mounted at /hosts (see host.route.ts): /hosts/:id/metrics*.
const router = Router()

router.get('/:id/metrics', validateQuery(MetricsRangeQuerySchema), MetricsController.getSeries)
router.get('/:id/metrics/latest', MetricsController.getLatest)

export default router
