import { Router } from 'express'

import AuthenticateMiddleware from '@common/middlewares/auth.middleware'

import AlertEventRoute from '@modules/alerts/alert-event.route'
import AlertRuleRoute from '@modules/alerts/alert-rule.route'
import AuditRoute from '@modules/audit/audit.route'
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
import WorkflowRoute from '@modules/workflows/workflow.route'

const router = Router()

const authAndRole = [AuthenticateMiddleware.authenticate, AuthenticateMiddleware.enforceViewerReadOnly]

router.use('/auth', AuthRoute)
router.use('/health', HealthRoute)
router.use('/webhooks', GitHubWebhookRoute)
router.use('/users', AuthenticateMiddleware.authenticate, UserRoute)
router.use('/audit-logs', ...authAndRole, AuditRoute)
router.use('/hosts', ...authAndRole, HostRoute)
router.use('/projects', ...authAndRole, ProjectRoute)
router.use('/deployments', ...authAndRole, DeploymentRoute)
router.use('/workflows', ...authAndRole, WorkflowRoute)
router.use('/generator', ...authAndRole, GeneratorRoute)
router.use('/metrics', ...authAndRole, MetricsRoute)
router.use('/alert-rules', ...authAndRole, AlertRuleRoute)
router.use('/alert-events', ...authAndRole, AlertEventRoute)
router.use('/notification-channels', ...authAndRole, NotificationRoute)
router.use('/http-monitors', ...authAndRole, HttpMonitorRoute)
router.use('/terminal', ...authAndRole, TerminalRoute)
router.use('/logs', ...authAndRole, LogRoute)
router.use('/sessions', ...authAndRole, SessionRoute)
router.use('/snippets', ...authAndRole, SnippetRoute)
router.use('/plugins', ...authAndRole, PluginRoute)

export default router
