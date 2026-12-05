import logger from '@common/config/logger'
import { DeploymentStatus } from '@common/constants/deploy.constant'

import { recordDeploymentMetric } from '@modules/prometheus/prometheus.service'

import { truncateLogExcerpt } from './deploy-log.hub'
import DeploymentStepRepository from './deployment-step.repository'
import DeploymentRepository from './deployment.repository'

const ORPHAN_NOTE = '\n[ShellDeck] Deployment marked failed because the API server restarted mid-run.\n'

class DeployRecoveryService {
  /** Marks any `running` or `queued` deployments left behind by a crashed/restarted API process as `failed` (D03). */
  static async recoverIncompleteDeployments(): Promise<number> {
    const incomplete = await DeploymentRepository.findIncomplete()
    if (incomplete.length === 0) return 0

    const finishedAt = new Date()
    for (const deployment of incomplete) {
      await DeploymentStepRepository.failIncompleteForDeployment(deployment.id)
      const logExcerpt = truncateLogExcerpt(`${deployment.logExcerpt ?? ''}${ORPHAN_NOTE}`)
      await DeploymentRepository.update(deployment.id, {
        status: DeploymentStatus.FAILED,
        finishedAt,
        logExcerpt
      })
      recordDeploymentMetric('failed')
    }

    logger.warn({ count: incomplete.length }, 'Recovered abandoned deployments from previous API run')
    return incomplete.length
  }
}

export default DeployRecoveryService
