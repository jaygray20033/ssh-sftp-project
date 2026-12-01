import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddHostMetricsTable1780000004000 implements MigrationInterface {
  name = 'AddHostMetricsTable1780000004000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "host_metrics" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, "host_id" uuid NOT NULL, "collected_at" TIMESTAMP NOT NULL, "cpu_percent" real NOT NULL, "mem_used_mb" integer NOT NULL, "mem_total_mb" integer NOT NULL, "disk_used_percent" real NOT NULL, "load1" real NOT NULL, "load5" real NOT NULL, "load15" real NOT NULL, "uptime_sec" bigint NOT NULL, "net_rx_bytes" bigint, "net_tx_bytes" bigint, "ok" boolean NOT NULL DEFAULT true, CONSTRAINT "PK_host_metrics_id" PRIMARY KEY ("id"))`
    )
    await queryRunner.query(
      `CREATE INDEX "IDX_host_metrics_host_id_collected_at" ON "host_metrics" ("host_id", "collected_at" DESC)`
    )
    await queryRunner.query(
      `ALTER TABLE "host_metrics" ADD CONSTRAINT "FK_host_metrics_host_id" FOREIGN KEY ("host_id") REFERENCES "hosts"("id") ON DELETE CASCADE ON UPDATE NO ACTION`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "host_metrics" DROP CONSTRAINT "FK_host_metrics_host_id"`)
    await queryRunner.query(`DROP INDEX "public"."IDX_host_metrics_host_id_collected_at"`)
    await queryRunner.query(`DROP TABLE "host_metrics"`)
  }
}
