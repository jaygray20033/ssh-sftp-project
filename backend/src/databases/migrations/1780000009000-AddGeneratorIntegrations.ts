import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddGeneratorIntegrations1780000009000 implements MigrationInterface {
  name = 'AddGeneratorIntegrations1780000009000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."generator_integrations_ai_provider_enum" AS ENUM('openai', 'gemini')`
    )
    await queryRunner.query(
      `CREATE TABLE "generator_integrations" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, "user_id" uuid NOT NULL, "github_encrypted_token" text, "github_username" character varying(120), "github_scopes" character varying(255), "github_connected_at" TIMESTAMP, "ai_enabled" boolean NOT NULL DEFAULT false, "ai_provider" "public"."generator_integrations_ai_provider_enum" NOT NULL DEFAULT 'openai', "ai_model" character varying(100), "ai_encrypted_api_key" text, CONSTRAINT "UQ_generator_integrations_user_id" UNIQUE ("user_id"), CONSTRAINT "PK_generator_integrations_id" PRIMARY KEY ("id"))`
    )
    await queryRunner.query(
      `ALTER TABLE "generator_integrations" ADD CONSTRAINT "FK_generator_integrations_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "generator_integrations" DROP CONSTRAINT "FK_generator_integrations_user_id"`)
    await queryRunner.query(`DROP TABLE "generator_integrations"`)
    await queryRunner.query(`DROP TYPE "public"."generator_integrations_ai_provider_enum"`)
  }
}
