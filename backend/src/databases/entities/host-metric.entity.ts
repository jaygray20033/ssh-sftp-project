import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm'

import { BaseEntity } from './base.entity'
import { Host } from './host.entity'

/**
 * One monitoring sample for a host (M01). Collected over SSH without any agent.
 * Failed collections are still stored with `ok = false` (no value columns set).
 */
@Entity('host_metrics')
@Index('IDX_host_metrics_host_id_collected_at', ['hostId', 'collectedAt'])
export class HostMetric extends BaseEntity {
  @ManyToOne(() => Host, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'host_id' })
  host: Host

  @Column({ type: 'uuid' })
  hostId: string

  @Column({ type: 'timestamp' })
  collectedAt: Date

  @Column({ type: 'real' })
  cpuPercent: number

  @Column({ type: 'int' })
  memUsedMb: number

  @Column({ type: 'int' })
  memTotalMb: number

  @Column({ type: 'real' })
  diskUsedPercent: number

  @Column({ type: 'real' })
  load1: number

  @Column({ type: 'real' })
  load5: number

  @Column({ type: 'real' })
  load15: number

  @Column({ type: 'bigint' })
  uptimeSec: number

  @Column({ type: 'bigint', nullable: true })
  netRxBytes: number | null

  @Column({ type: 'bigint', nullable: true })
  netTxBytes: number | null

  // False when collection failed; value columns keep their zero defaults.
  @Column({ type: 'boolean', default: true })
  ok: boolean
}
