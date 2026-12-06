import { AutomationWorkflow } from '@entities/automation-workflow.entity'

import AppDataSource from '@databases/data-source'

class WorkflowRepository {
  private static get repo() {
    return AppDataSource.getDataSource().getRepository(AutomationWorkflow)
  }

  static async findAllByUserId(userId: string): Promise<AutomationWorkflow[]> {
    return this.repo.find({
      where: { userId },
      order: { updatedAt: 'DESC' }
    })
  }

  static async findByIdAndUserId(id: string, userId: string): Promise<AutomationWorkflow | null> {
    return this.repo.findOne({ where: { id, userId } })
  }

  static async findByUserIdAndName(userId: string, name: string): Promise<AutomationWorkflow | null> {
    return this.repo.findOne({ where: { userId, name } })
  }

  static async create(data: Partial<AutomationWorkflow>): Promise<AutomationWorkflow> {
    const entity = this.repo.create(data)
    return this.repo.save(entity)
  }

  static async update(id: string, userId: string, data: Partial<AutomationWorkflow>): Promise<void> {
    await this.repo.update({ id, userId }, data)
  }

  static async delete(id: string, userId: string): Promise<void> {
    await this.repo.delete({ id, userId })
  }
}

export default WorkflowRepository
