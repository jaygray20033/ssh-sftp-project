import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddWorkflowAutomationTables1780000011000 implements MigrationInterface {
  name = 'AddWorkflowAutomationTables1780000011000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE "public"."automation_workflows_source_type_enum" AS ENUM('git', 'upload')`)
    await queryRunner.query(
      `CREATE TYPE "public"."automation_workflows_last_run_status_enum" AS ENUM('idle', 'running', 'success', 'failed')`
    )

    await queryRunner.query(
      `CREATE TABLE "automation_workflows" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, "name" character varying(100) NOT NULL, "user_id" uuid NOT NULL, "host_id" uuid NOT NULL, "project_id" uuid, "http_monitor_id" uuid, "source_type" "public"."automation_workflows_source_type_enum" NOT NULL DEFAULT 'git', "repo_url" character varying(512), "branch" character varying(128) NOT NULL DEFAULT 'main', "deploy_path" character varying(512) NOT NULL, "domain" character varying(255), "app_port" integer, "encrypted_env" text, "enable_provision" boolean NOT NULL DEFAULT false, "enable_stack_detection" boolean NOT NULL DEFAULT true, "enable_cicd_generator" boolean NOT NULL DEFAULT true, "open_github_pr" boolean NOT NULL DEFAULT false, "enable_deploy" boolean NOT NULL DEFAULT true, "enable_nginx_proxy" boolean NOT NULL DEFAULT false, "enable_ssl_certbot" boolean NOT NULL DEFAULT false, "certbot_email" character varying(255), "enable_monitoring" boolean NOT NULL DEFAULT true, "notify_on_finish" boolean NOT NULL DEFAULT true, "has_uploaded_archive" boolean NOT NULL DEFAULT false, "last_run_status" "public"."automation_workflows_last_run_status_enum" NOT NULL DEFAULT 'idle', "last_run_at" TIMESTAMP, CONSTRAINT "UQ_automation_workflows_user_name" UNIQUE ("user_id", "name"), CONSTRAINT "PK_automation_workflows_id" PRIMARY KEY ("id"))`
    )
    await queryRunner.query(`CREATE INDEX "IDX_automation_workflows_user_id" ON "automation_workflows" ("user_id")`)
    await queryRunner.query(
      `ALTER TABLE "automation_workflows" ADD CONSTRAINT "FK_automation_workflows_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "automation_workflows" ADD CONSTRAINT "FK_automation_workflows_host_id" FOREIGN KEY ("host_id") REFERENCES "hosts"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "automation_workflows" ADD CONSTRAINT "FK_automation_workflows_project_id" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "automation_workflows" ADD CONSTRAINT "FK_automation_workflows_http_monitor_id" FOREIGN KEY ("http_monitor_id") REFERENCES "http_monitors"("id") ON DELETE SET NULL ON UPDATE NO ACTION`
    )

    await queryRunner.query(
      `CREATE TABLE "automation_workflow_runs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, "workflow_id" uuid NOT NULL, "user_id" uuid NOT NULL, "deployment_id" uuid, "status" character varying(24) NOT NULL, "triggered_by" character varying(24) NOT NULL DEFAULT 'manual', "detected_stack" jsonb, "generated_cicd" jsonb, "pr_url" character varying(512), "steps" jsonb NOT NULL, "started_at" TIMESTAMP NOT NULL, "finished_at" TIMESTAMP, CONSTRAINT "PK_automation_workflow_runs_id" PRIMARY KEY ("id"))`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_automation_workflow_runs_workflow_started" ON "automation_workflow_runs" ("workflow_id", "started_at" DESC)`
    )
    await queryRunner.query(
      `ALTER TABLE "automation_workflow_runs" ADD CONSTRAINT "FK_automation_workflow_runs_workflow_id" FOREIGN KEY ("workflow_id") REFERENCES "automation_workflows"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "automation_workflow_runs" ADD CONSTRAINT "FK_automation_workflow_runs_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "automation_workflow_runs" DROP CONSTRAINT "FK_automation_workflow_runs_user_id"`
    )
    await queryRunner.query(
      `ALTER TABLE "automation_workflow_runs" DROP CONSTRAINT "FK_automation_workflow_runs_workflow_id"`
    )
    await queryRunner.query(`DROP INDEX "public"."IDX_automation_workflow_runs_workflow_started"`)
    await queryRunner.query(`DROP TABLE "automation_workflow_runs"`)

    await queryRunner.query(
      `ALTER TABLE "automation_workflows" DROP CONSTRAINT "FK_automation_workflows_http_monitor_id"`
    )
    await queryRunner.query(`ALTER TABLE "automation_workflows" DROP CONSTRAINT "FK_automation_workflows_project_id"`)
    await queryRunner.query(`ALTER TABLE "automation_workflows" DROP CONSTRAINT "FK_automation_workflows_host_id"`)
    await queryRunner.query(`ALTER TABLE "automation_workflows" DROP CONSTRAINT "FK_automation_workflows_user_id"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_automation_workflows_user_id"`)
    await queryRunner.query(`DROP TABLE "automation_workflows"`)
    await queryRunner.query(`DROP TYPE "public"."automation_workflows_last_run_status_enum"`)
    await queryRunner.query(`DROP TYPE "public"."automation_workflows_source_type_enum"`)
  }
}
