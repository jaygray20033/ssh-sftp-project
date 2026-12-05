import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddAuditLogsAndRoles1780000010000 implements MigrationInterface {
  name = 'AddAuditLogsAndRoles1780000010000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Upgrade `users_role_enum` from ('admin', 'user') to ('admin', 'operator', 'viewer')
    await queryRunner.query(`ALTER TYPE "public"."users_role_enum" RENAME TO "users_role_enum_old"`)
    await queryRunner.query(`CREATE TYPE "public"."users_role_enum" AS ENUM('admin', 'operator', 'viewer')`)
    await queryRunner.query(`ALTER TABLE "users" ALTER COLUMN "role" DROP DEFAULT`)
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "role" TYPE "public"."users_role_enum" USING (CASE WHEN "role"::text = 'user' THEN 'operator' ELSE "role"::text END)::"public"."users_role_enum"`
    )
    await queryRunner.query(`ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'operator'`)
    await queryRunner.query(`DROP TYPE "public"."users_role_enum_old"`)

    // Ensure at least one admin exists on existing single-owner installations
    await queryRunner.query(`
      UPDATE "users"
      SET "role" = 'admin'
      WHERE "id" = (
        SELECT "id" FROM "users"
        WHERE "deleted_at" IS NULL
        ORDER BY "created_at" ASC
        LIMIT 1
      )
      AND NOT EXISTS (
        SELECT 1 FROM "users" WHERE "role" = 'admin' AND "deleted_at" IS NULL
      )
    `)

    // 2. Create `audit_logs` table (X02)
    await queryRunner.query(
      `CREATE TABLE "audit_logs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, "user_id" uuid, "actor_email" character varying(255), "action" character varying(64) NOT NULL, "target_type" character varying(64) NOT NULL, "target_id" character varying(128), "target_label" character varying(255), "metadata" jsonb, "ip_address" character varying(64), CONSTRAINT "PK_audit_logs_id" PRIMARY KEY ("id"))`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_audit_logs_user_created_at" ON "audit_logs" ("user_id", "created_at" DESC)`
    )
    await queryRunner.query(`CREATE INDEX "IDX_audit_logs_created_at" ON "audit_logs" ("created_at" DESC)`)
    await queryRunner.query(
      `ALTER TABLE "audit_logs" ADD CONSTRAINT "FK_audit_logs_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "audit_logs" DROP CONSTRAINT "FK_audit_logs_user_id"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_audit_logs_created_at"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_audit_logs_user_created_at"`)
    await queryRunner.query(`DROP TABLE "audit_logs"`)

    await queryRunner.query(`ALTER TYPE "public"."users_role_enum" RENAME TO "users_role_enum_new"`)
    await queryRunner.query(`CREATE TYPE "public"."users_role_enum" AS ENUM('admin', 'user')`)
    await queryRunner.query(`ALTER TABLE "users" ALTER COLUMN "role" DROP DEFAULT`)
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "role" TYPE "public"."users_role_enum" USING (CASE WHEN "role"::text = 'admin' THEN 'admin' ELSE 'user' END)::"public"."users_role_enum"`
    )
    await queryRunner.query(`ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'user'`)
    await queryRunner.query(`DROP TYPE "public"."users_role_enum_new"`)
  }
}
