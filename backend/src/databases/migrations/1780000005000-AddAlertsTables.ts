import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddAlertsTables1780000005000 implements MigrationInterface {
  name = 'AddAlertsTables1780000005000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."alert_rules_metric_enum" AS ENUM('cpu', 'mem', 'disk', 'load', 'down')`
    )
    await queryRunner.query(`CREATE TYPE "public"."alert_rules_operator_enum" AS ENUM('gt', 'gte', 'lt', 'lte', 'eq')`)
    await queryRunner.query(`CREATE TYPE "public"."alert_events_state_enum" AS ENUM('firing', 'resolved')`)

    await queryRunner.query(
      `CREATE TABLE "alert_rules" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, "name" character varying(100) NOT NULL, "host_id" uuid, "metric" "public"."alert_rules_metric_enum" NOT NULL, "operator" "public"."alert_rules_operator_enum" NOT NULL, "threshold" real NOT NULL, "for_seconds" integer NOT NULL DEFAULT 0, "cooldown_sec" integer NOT NULL DEFAULT 300, "enabled" boolean NOT NULL DEFAULT true, "user_id" uuid NOT NULL, CONSTRAINT "PK_alert_rules_id" PRIMARY KEY ("id"))`
    )
    await queryRunner.query(`CREATE INDEX "IDX_alert_rules_user_id" ON "alert_rules" ("user_id")`)
    await queryRunner.query(`CREATE INDEX "IDX_alert_rules_host_id" ON "alert_rules" ("host_id")`)
    await queryRunner.query(
      `ALTER TABLE "alert_rules" ADD CONSTRAINT "FK_alert_rules_host_id" FOREIGN KEY ("host_id") REFERENCES "hosts"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "alert_rules" ADD CONSTRAINT "FK_alert_rules_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    )

    await queryRunner.query(
      `CREATE TABLE "alert_events" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, "rule_id" uuid, "host_id" uuid, "host_label" character varying(255) NOT NULL, "metric" character varying(32) NOT NULL, "state" "public"."alert_events_state_enum" NOT NULL, "value" real NOT NULL, "threshold" real NOT NULL, "started_at" TIMESTAMP NOT NULL, "resolved_at" TIMESTAMP, "user_id" uuid NOT NULL, CONSTRAINT "PK_alert_events_id" PRIMARY KEY ("id"))`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_alert_events_user_started_at" ON "alert_events" ("user_id", "started_at" DESC)`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_alert_events_rule_host_state" ON "alert_events" ("rule_id", "host_id", "state")`
    )
    await queryRunner.query(
      `ALTER TABLE "alert_events" ADD CONSTRAINT "FK_alert_events_rule_id" FOREIGN KEY ("rule_id") REFERENCES "alert_rules"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "alert_events" ADD CONSTRAINT "FK_alert_events_host_id" FOREIGN KEY ("host_id") REFERENCES "hosts"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    )
    await queryRunner.query(
      `ALTER TABLE "alert_events" ADD CONSTRAINT "FK_alert_events_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "alert_events" DROP CONSTRAINT "FK_alert_events_user_id"`)
    await queryRunner.query(`ALTER TABLE "alert_events" DROP CONSTRAINT "FK_alert_events_host_id"`)
    await queryRunner.query(`ALTER TABLE "alert_events" DROP CONSTRAINT "FK_alert_events_rule_id"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_alert_events_rule_host_state"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_alert_events_user_started_at"`)
    await queryRunner.query(`DROP TABLE "alert_events"`)

    await queryRunner.query(`ALTER TABLE "alert_rules" DROP CONSTRAINT "FK_alert_rules_user_id"`)
    await queryRunner.query(`ALTER TABLE "alert_rules" DROP CONSTRAINT "FK_alert_rules_host_id"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_alert_rules_host_id"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_alert_rules_user_id"`)
    await queryRunner.query(`DROP TABLE "alert_rules"`)

    await queryRunner.query(`DROP TYPE "public"."alert_events_state_enum"`)
    await queryRunner.query(`DROP TYPE "public"."alert_rules_operator_enum"`)
    await queryRunner.query(`DROP TYPE "public"."alert_rules_metric_enum"`)
  }
}
