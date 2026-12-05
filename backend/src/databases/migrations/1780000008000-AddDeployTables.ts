import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddDeployTables1780000008000 implements MigrationInterface {
  name = 'AddDeployTables1780000008000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."projects_preset_enum" AS ENUM('node-pm2', 'docker-compose', 'static-nginx', 'nextjs', 'php-laravel')`
    )
    await queryRunner.query(
      `CREATE TYPE "public"."deployments_status_enum" AS ENUM('queued', 'running', 'success', 'failed', 'cancelled', 'rolled_back')`
    )
    await queryRunner.query(`CREATE TYPE "public"."deployments_triggered_by_enum" AS ENUM('manual', 'webhook')`)
    await queryRunner.query(
      `CREATE TYPE "public"."deployment_steps_status_enum" AS ENUM('pending', 'running', 'success', 'failed', 'skipped', 'cancelled')`
    )

    await queryRunner.query(
      `CREATE TABLE "projects" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, "name" character varying(100) NOT NULL, "host_id" uuid NOT NULL, "repo_url" character varying(512) NOT NULL, "branch" character varying(128) NOT NULL DEFAULT 'main', "deploy_path" character varying(512) NOT NULL, "preset" "public"."projects_preset_enum" NOT NULL, "install_command" character varying(1000) NOT NULL DEFAULT '', "build_command" character varying(1000) NOT NULL DEFAULT '', "start_command" character varying(1000) NOT NULL DEFAULT '', "health_check_url" character varying(2048), "health_check_retries" integer NOT NULL DEFAULT 5, "auto_rollback" boolean NOT NULL DEFAULT true, "keep_releases" integer NOT NULL DEFAULT 5, "webhook_secret" text, "encrypted_env" text, "deploy_key_public" text, "current_release" character varying(64), "user_id" uuid NOT NULL, CONSTRAINT "UQ_projects_user_name" UNIQUE ("user_id", "name"), CONSTRAINT "PK_projects_id" PRIMARY KEY ("id"))`
    )
    await queryRunner.query(`CREATE INDEX "IDX_projects_user_id" ON "projects" ("user_id")`)
    await queryRunner.query(`CREATE INDEX "IDX_projects_host_id" ON "projects" ("host_id")`)
    await queryRunner.query(
      `ALTER TABLE "projects" ADD CONSTRAINT "FK_projects_host_id" FOREIGN KEY ("host_id") REFERENCES "hosts"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "projects" ADD CONSTRAINT "FK_projects_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    )

    await queryRunner.query(
      `CREATE TABLE "deployments" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, "project_id" uuid NOT NULL, "user_id" uuid NOT NULL, "status" "public"."deployments_status_enum" NOT NULL, "commit_sha" character varying(64), "release_name" character varying(64), "is_rollback" boolean NOT NULL DEFAULT false, "triggered_by" "public"."deployments_triggered_by_enum" NOT NULL, "started_at" TIMESTAMP NOT NULL, "finished_at" TIMESTAMP, "log_excerpt" text, CONSTRAINT "PK_deployments_id" PRIMARY KEY ("id"))`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_deployments_project_started_at" ON "deployments" ("project_id", "started_at" DESC)`
    )
    await queryRunner.query(`CREATE INDEX "IDX_deployments_user_id" ON "deployments" ("user_id")`)
    await queryRunner.query(
      `ALTER TABLE "deployments" ADD CONSTRAINT "FK_deployments_project_id" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "deployments" ADD CONSTRAINT "FK_deployments_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    )

    await queryRunner.query(
      `CREATE TABLE "deployment_steps" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, "deployment_id" uuid NOT NULL, "name" character varying(64) NOT NULL, "status" "public"."deployment_steps_status_enum" NOT NULL, "exit_code" integer, "duration_ms" integer, "order" integer NOT NULL, CONSTRAINT "PK_deployment_steps_id" PRIMARY KEY ("id"))`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_deployment_steps_deployment_order" ON "deployment_steps" ("deployment_id", "order" ASC)`
    )
    await queryRunner.query(
      `ALTER TABLE "deployment_steps" ADD CONSTRAINT "FK_deployment_steps_deployment_id" FOREIGN KEY ("deployment_id") REFERENCES "deployments"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "deployment_steps" DROP CONSTRAINT "FK_deployment_steps_deployment_id"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_deployment_steps_deployment_order"`)
    await queryRunner.query(`DROP TABLE "deployment_steps"`)

    await queryRunner.query(`ALTER TABLE "deployments" DROP CONSTRAINT "FK_deployments_user_id"`)
    await queryRunner.query(`ALTER TABLE "deployments" DROP CONSTRAINT "FK_deployments_project_id"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_deployments_user_id"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_deployments_project_started_at"`)
    await queryRunner.query(`DROP TABLE "deployments"`)

    await queryRunner.query(`ALTER TABLE "projects" DROP CONSTRAINT "FK_projects_user_id"`)
    await queryRunner.query(`ALTER TABLE "projects" DROP CONSTRAINT "FK_projects_host_id"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_projects_host_id"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_projects_user_id"`)
    await queryRunner.query(`DROP TABLE "projects"`)

    await queryRunner.query(`DROP TYPE "public"."deployment_steps_status_enum"`)
    await queryRunner.query(`DROP TYPE "public"."deployments_triggered_by_enum"`)
    await queryRunner.query(`DROP TYPE "public"."deployments_status_enum"`)
    await queryRunner.query(`DROP TYPE "public"."projects_preset_enum"`)
  }
}
