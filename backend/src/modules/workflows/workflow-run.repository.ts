import { AutomationWorkflowRun } from '@entities/automation-workflow-run.entity'

import AppDataSource from '@databases/data-source'

class WorkflowRunRepository {
  private static get repo() {
    return AppDataSource.getDataSource().getRepository(AutomationWorkflowRun)
  }

  static async create(data: Partial<AutomationWorkflowRun>): Promise<AutomationWorkflowRun> {
    const entity = this.repo.create(data)
    return this.repo.save(entity)
  }

  static async update(id: string, data: Partial<AutomationWorkflowRun>): Promise<void> {
    await this.repo.update({ id }, data as Parameters<typeof this.repo.update>[1])
  }

  static async findByIdAndUserId(id: string, userId: string): Promise<AutomationWorkflowRun | null> {
    return this.repo.findOne({ where: { id, userId } })
  }

  static async findByWorkflowId(
    workflowId: string,
    userId: string,
    limit = 20,
    offset = 0
  ): Promise<[AutomationWorkflowRun[], number]> {
    return this.repo.findAndCount({
      where: { workflowId, userId },
      order: { startedAt: 'DESC' },
      take: limit,
      skip: offset
    })
  }
}

export default WorkflowRunRepository
