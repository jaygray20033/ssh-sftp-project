import { Router } from 'express'

import MetricsController from './metrics.controller'

// Mounted at /metrics (authenticated in modules/index.ts).
const router = Router()

router.get('/overview', MetricsController.getOverview)

export default router
