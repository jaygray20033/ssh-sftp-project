import 'reflect-metadata'
import { In } from 'typeorm'

import { DeploymentStepStatus } from '@common/constants/deploy.constant'

import { DeploymentStep } from '@entities/deployment-step.entity'

import AppDataSource from '@databases/data-source'

class DeploymentStepRepository {
  static findByDeploymentId(deploymentId: string): Promise<DeploymentStep[]> {
    return this.repo.find({
      where: { deploymentId },
      order: { order: 'ASC' }
    })
  }

  static async createMany(steps: Array<Partial<DeploymentStep>>): Promise<DeploymentStep[]> {
    const entities = steps.map((s) => this.repo.create(s))
    return this.repo.save(entities)
  }

  static async update(id: string, data: Partial<DeploymentStep>): Promise<void> {
    await this.repo.update({ id }, data)
  }

  static async failIncompleteForDeployment(deploymentId: string): Promise<void> {
    await this.repo.update(
      {
        deploymentId,
        status: In([DeploymentStepStatus.PENDING, DeploymentStepStatus.RUNNING])
      },
      { status: DeploymentStepStatus.FAILED }
    )
  }

  static async cancelPendingForDeployment(deploymentId: string): Promise<void> {
    await this.repo.update(
      {
        deploymentId,
        status: DeploymentStepStatus.PENDING
      },
      { status: DeploymentStepStatus.CANCELLED }
    )
  }

  private static get repo() {
    return AppDataSource.getDataSource().getRepository(DeploymentStep)
  }
}

export default DeploymentStepRepository
