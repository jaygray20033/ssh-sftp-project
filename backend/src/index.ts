import 'dotenv/config'

import env from '@common/config/env'
import logger from '@common/config/logger'

import AlertEvaluatorService from '@modules/alerts/alert.evaluator'
import { registerAuditSink } from '@modules/audit/audit.bus'
import AuditService from '@modules/audit/audit.service'
import { attachDeployLogGateway, closeDeployLogGateway } from '@modules/deployments/deploy-log.gateway'
import DeployRecoveryService from '@modules/deployments/deploy.recovery'
import DeployRunner from '@modules/deployments/deploy.runner'
import HostHealthService from '@modules/hosts/host-health.service'
import HostService from '@modules/hosts/host.service'
import HttpMonitorChecker from '@modules/http-monitors/http-monitor.checker'
import { attachLogStreamGateway, closeLogStreamGateway } from '@modules/log-stream/log-stream.gateway'
import MetricsCollectorService from '@modules/metrics/metrics.collector'
import { startMetricsRetentionJob } from '@modules/metrics/metrics.job'
import NotificationService from '@modules/notifications/notification.service'
import PluginRoute from '@modules/plugins/plugin.route'
import PluginService from '@modules/plugins/plugin.service'
import { startSessionLogRetentionJob } from '@modules/sessions/session-log.job'
import SftpService from '@modules/sftp/sftp.service'
import { attachTerminalGateway, closeTerminalGateway } from '@modules/terminal/terminal.gateway'

import AppDataSource from '@databases/data-source'

import app from './app'

const bootstrap = async () => {
  const dataSource = await AppDataSource.connect()

  if (env.AUTO_MIGRATE) {
    const migrations = await dataSource.runMigrations()
    logger.info(`Migrations applied: ${migrations.length}`)
  }

  await DeployRecoveryService.recoverIncompleteDeployments()
  HostService.onHostDeleted((hostId) => DeployRunner.cancelForHost(hostId))
  registerAuditSink((evt) => AuditService.persist(evt))

  PluginService.load()
  PluginService.registerRoutes(PluginRoute)
  AlertEvaluatorService.onTransition(async (event) => {
    await NotificationService.notifyAlertEvent(event)
  })

  const server = app.listen(env.PORT, () => {
    logger.info(`Server is running on port ${env.PORT}`)
  })

  attachTerminalGateway(server)
  attachLogStreamGateway(server)
  attachDeployLogGateway(server)
  const stopSessionLogRetentionJob = startSessionLogRetentionJob()
  const stopHostHealthJob = HostHealthService.startJob()
  const stopMetricsJob = MetricsCollectorService.startJob()
  const stopMetricsRetentionJob = startMetricsRetentionJob()
  const stopHttpMonitorsJob = HttpMonitorChecker.startJob()

  const gracefulShutdown = async (signal: string) => {
    logger.info(`${signal} received. Shutting down gracefully...`)

    stopSessionLogRetentionJob()
    stopHostHealthJob()
    stopMetricsJob()
    stopMetricsRetentionJob()
    stopHttpMonitorsJob()
    await closeTerminalGateway()
    await closeLogStreamGateway()
    await closeDeployLogGateway()
    SftpService.closeAll()

    server.close(async () => {
      try {
        if (dataSource.isInitialized) {
          await dataSource.destroy()
          logger.info('Database connection closed')
        }
      } catch (err) {
        logger.error(err, 'Error closing database connection')
      }
      logger.info('Server closed')
      process.exit(0)
    })

    setTimeout(() => {
      logger.error('Forced shutdown after timeout')
      process.exit(1)
    }, 10_000)
  }

  process.on('SIGINT', () => gracefulShutdown('SIGINT'))
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'))
}

bootstrap().catch((err) => {
  logger.fatal(err, 'Failed to start server')
  process.exit(1)
})
