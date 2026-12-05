import { Router } from 'express'

import AuthenticateMiddleware from '@common/middlewares/auth.middleware'

import AlertEventRoute from '@modules/alerts/alert-event.route'
import AlertRuleRoute from '@modules/alerts/alert-rule.route'
import AuthRoute from '@modules/auth/auth.route'
import DeploymentRoute from '@modules/deployments/deployment.route'
import GeneratorRoute from '@modules/generator/generator.route'
import HealthRoute from '@modules/health/health.route'
import HostRoute from '@modules/hosts/host.route'
import HttpMonitorRoute from '@modules/http-monitors/http-monitor.route'
import LogRoute from '@modules/log-stream/log.route'
import MetricsRoute from '@modules/metrics/metrics.route'
import NotificationRoute from '@modules/notifications/notification.route'
import PluginRoute from '@modules/plugins/plugin.route'
import ProjectRoute from '@modules/projects/project.route'
import SessionRoute from '@modules/sessions/session.route'
import SnippetRoute from '@modules/snippets/snippet.route'
import TerminalRoute from '@modules/terminal/terminal.route'
import UserRoute from '@modules/user/user.route'
import GitHubWebhookRoute from '@modules/webhooks/github-webhook.route'

const router = Router()

router.use('/auth', AuthRoute)
router.use('/health', HealthRoute)
router.use('/webhooks', GitHubWebhookRoute)
router.use('/users', AuthenticateMiddleware.authenticate, UserRoute)
router.use('/hosts', AuthenticateMiddleware.authenticate, HostRoute)
router.use('/projects', AuthenticateMiddleware.authenticate, ProjectRoute)
router.use('/deployments', AuthenticateMiddleware.authenticate, DeploymentRoute)
router.use('/generator', AuthenticateMiddleware.authenticate, GeneratorRoute)
router.use('/metrics', AuthenticateMiddleware.authenticate, MetricsRoute)
router.use('/alert-rules', AuthenticateMiddleware.authenticate, AlertRuleRoute)
router.use('/alert-events', AuthenticateMiddleware.authenticate, AlertEventRoute)
router.use('/notification-channels', AuthenticateMiddleware.authenticate, NotificationRoute)
router.use('/http-monitors', AuthenticateMiddleware.authenticate, HttpMonitorRoute)
router.use('/terminal', AuthenticateMiddleware.authenticate, TerminalRoute)
router.use('/logs', AuthenticateMiddleware.authenticate, LogRoute)
router.use('/sessions', AuthenticateMiddleware.authenticate, SessionRoute)
router.use('/snippets', AuthenticateMiddleware.authenticate, SnippetRoute)
router.use('/plugins', AuthenticateMiddleware.authenticate, PluginRoute)

export default router
