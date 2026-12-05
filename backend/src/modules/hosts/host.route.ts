import { Router } from 'express'

import { sshTestRateLimiterMiddleware, validateBody, validateQuery } from '@common/middlewares'

import CronHostRoute from '@modules/cron/cron-host.route'
import MetricsHostRoute from '@modules/metrics/metrics-host.route'
import NginxHostRoute from '@modules/nginx/nginx-host.route'
import ProvisionHostRoute from '@modules/provision/provision-host.route'
import SftpRoute from '@modules/sftp/sftp.route'
import SystemHostRoute from '@modules/system/system-host.route'

import { CreateHostBodySchema, ListHostsQuerySchema, TrustHostKeyBodySchema, UpdateHostBodySchema } from './dto'
import HostController from './host.controller'

const router = Router()

router.get('/', validateQuery(ListHostsQuerySchema), HostController.getHosts)
router.get('/:id', HostController.getHostById)
router.post('/', validateBody(CreateHostBodySchema), HostController.createHost)
router.patch('/:id', validateBody(UpdateHostBodySchema), HostController.updateHost)
router.delete('/:id', HostController.deleteHost)
router.post('/:id/test', sshTestRateLimiterMiddleware, HostController.testHost)
router.post('/:id/trust-host-key', validateBody(TrustHostKeyBodySchema), HostController.trustHostKey)

// B08: SFTP endpoints live under /hosts/:id/sftp/*.
router.use(SftpRoute)
// M03: metrics endpoints live under /hosts/:id/metrics*.
router.use(MetricsHostRoute)
// M08: read-only process/service/container/port inspector under /hosts/:id/system/*.
router.use(SystemHostRoute)
// X03: Nginx configuration & Let's Encrypt HTTPS management under /hosts/:id/nginx/*.
router.use(NginxHostRoute)
// X04: User crontab management under /hosts/:id/cron*.
router.use(CronHostRoute)
// X05: Server provisioning pre-flight & step runner under /hosts/:id/provision/*.
router.use(ProvisionHostRoute)

export default router
