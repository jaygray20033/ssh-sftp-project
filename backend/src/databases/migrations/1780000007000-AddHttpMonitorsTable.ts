import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddHttpMonitorsTable1780000007000 implements MigrationInterface {
  name = 'AddHttpMonitorsTable1780000007000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "http_monitors" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, "name" character varying(100) NOT NULL, "url" character varying(2048) NOT NULL, "interval_sec" integer NOT NULL DEFAULT 60, "expected_status" integer NOT NULL DEFAULT 200, "timeout_ms" integer NOT NULL DEFAULT 5000, "slow_threshold_ms" integer NOT NULL DEFAULT 2000, "enabled" boolean NOT NULL DEFAULT true, "last_status" character varying(16) NOT NULL DEFAULT 'unknown', "status_code" integer, "response_ms" integer, "ssl_expires_at" TIMESTAMP, "last_error" character varying(500), "last_checked_at" TIMESTAMP, "user_id" uuid NOT NULL, CONSTRAINT "PK_http_monitors_id" PRIMARY KEY ("id"))`
    )
    await queryRunner.query(`CREATE INDEX "IDX_http_monitors_user_id" ON "http_monitors" ("user_id")`)
    await queryRunner.query(
      `ALTER TABLE "http_monitors" ADD CONSTRAINT "FK_http_monitors_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    )

    await queryRunner.query(`ALTER TABLE "alert_events" ADD "http_monitor_id" uuid`)
    await queryRunner.query(
      `ALTER TABLE "alert_events" ADD CONSTRAINT "FK_alert_events_http_monitor_id" FOREIGN KEY ("http_monitor_id") REFERENCES "http_monitors"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "alert_events" DROP CONSTRAINT "FK_alert_events_http_monitor_id"`)
    await queryRunner.query(`ALTER TABLE "alert_events" DROP COLUMN "http_monitor_id"`)

    await queryRunner.query(`ALTER TABLE "http_monitors" DROP CONSTRAINT "FK_http_monitors_user_id"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_http_monitors_user_id"`)
    await queryRunner.query(`DROP TABLE "http_monitors"`)
  }
}
