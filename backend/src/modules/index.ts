import { Router } from 'express'

import AuthenticateMiddleware from '@common/middlewares/auth.middleware'

import AuthRoute from '@modules/auth/auth.route'
import HealthRoute from '@modules/health/health.route'
import HostRoute from '@modules/hosts/host.route'
import MetricsRoute from '@modules/metrics/metrics.route'
import PluginRoute from '@modules/plugins/plugin.route'
import SessionRoute from '@modules/sessions/session.route'
import SnippetRoute from '@modules/snippets/snippet.route'
import TerminalRoute from '@modules/terminal/terminal.route'
import UserRoute from '@modules/user/user.route'

const router = Router()

router.use('/auth', AuthRoute)
router.use('/health', HealthRoute)
router.use('/users', AuthenticateMiddleware.authenticate, UserRoute)
router.use('/hosts', AuthenticateMiddleware.authenticate, HostRoute)
router.use('/metrics', AuthenticateMiddleware.authenticate, MetricsRoute)
router.use('/terminal', AuthenticateMiddleware.authenticate, TerminalRoute)
router.use('/sessions', AuthenticateMiddleware.authenticate, SessionRoute)
router.use('/snippets', AuthenticateMiddleware.authenticate, SnippetRoute)
router.use('/plugins', AuthenticateMiddleware.authenticate, PluginRoute)

export default router
