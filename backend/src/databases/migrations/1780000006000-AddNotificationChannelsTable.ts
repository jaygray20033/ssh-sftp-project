import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddNotificationChannelsTable1780000006000 implements MigrationInterface {
  name = 'AddNotificationChannelsTable1780000006000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."notification_channels_type_enum" AS ENUM('telegram', 'webhook', 'email')`
    )
    await queryRunner.query(
      `CREATE TABLE "notification_channels" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, "name" character varying(100) NOT NULL, "type" "public"."notification_channels_type_enum" NOT NULL, "encrypted_config" text NOT NULL, "enabled" boolean NOT NULL DEFAULT true, "user_id" uuid NOT NULL, CONSTRAINT "PK_notification_channels_id" PRIMARY KEY ("id"))`
    )
    await queryRunner.query(`CREATE INDEX "IDX_notification_channels_user_id" ON "notification_channels" ("user_id")`)
    await queryRunner.query(
      `ALTER TABLE "notification_channels" ADD CONSTRAINT "FK_notification_channels_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "notification_channels" DROP CONSTRAINT "FK_notification_channels_user_id"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_notification_channels_user_id"`)
    await queryRunner.query(`DROP TABLE "notification_channels"`)
    await queryRunner.query(`DROP TYPE "public"."notification_channels_type_enum"`)
  }
}
