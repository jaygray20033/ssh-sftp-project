import { GeneratorIntegration } from '@entities/generator-integration.entity'

import AppDataSource from '@databases/data-source'

class GeneratorIntegrationRepository {
  private static get repo() {
    return AppDataSource.getDataSource().getRepository(GeneratorIntegration)
  }

  static async findByUserId(userId: string): Promise<GeneratorIntegration | null> {
    return this.repo.findOne({ where: { userId } })
  }

  static async upsertForUser(
    userId: string,
    patch: Partial<Omit<GeneratorIntegration, 'id' | 'userId' | 'user' | 'createdAt' | 'updatedAt' | 'deletedAt'>>
  ): Promise<GeneratorIntegration> {
    const existing = await this.findByUserId(userId)
    if (existing) {
      Object.assign(existing, patch)
      return this.repo.save(existing)
    }
    const created = this.repo.create({
      userId,
      githubEncryptedToken: null,
      githubUsername: null,
      githubScopes: null,
      githubConnectedAt: null,
      aiEnabled: false,
      aiProvider: 'openai',
      aiModel: null,
      aiEncryptedApiKey: null,
      ...patch
    })
    return this.repo.save(created)
  }

  static async deleteByUserId(userId: string): Promise<void> {
    await this.repo.delete({ userId })
  }
}

export default GeneratorIntegrationRepository
