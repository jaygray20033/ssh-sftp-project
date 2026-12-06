import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddWorkflowFrontendDeployPath1780000012000 implements MigrationInterface {
  name = 'AddWorkflowFrontendDeployPath1780000012000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "automation_workflows" ADD COLUMN IF NOT EXISTS "frontend_deploy_path" character varying(512)`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "automation_workflows" DROP COLUMN IF EXISTS "frontend_deploy_path"`)
  }
}
