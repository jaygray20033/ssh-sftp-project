import { Activity, Cpu, HardDrive, Server } from 'lucide-react'
import type { MetricsOverview } from '@lib/types'
import { StatCard } from './StatCard'

// M04 dashboard row: host counts + the busiest host from /metrics/overview.
export function MonitoringCards({ overview }: { overview: MetricsOverview | null }) {
  const summary = overview?.summary

  return (
    <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
      <StatCard
        icon={Server}
        label='Host đang chạy'
        value={summary ? `${summary.up}/${summary.total}` : '—'}
        hint={summary ? `${summary.down} mất kết nối · ${summary.unknown} chưa kiểm tra` : 'Chưa có dữ liệu'}
        tone='var(--accent-mint)'
      />
      <StatCard
        icon={Activity}
        label='Host mất kết nối'
        value={summary ? String(summary.down) : '—'}
        hint={summary?.down ? 'Kiểm tra ngay trong trang host' : 'Tất cả host đều ổn'}
        tone='var(--primary)'
      />
      <StatCard
        icon={Cpu}
        label='CPU cao nhất'
        value={summary?.topCpu ? `${summary.topCpu.value.toFixed(0)}%` : '—'}
        hint={summary?.topCpu?.name ?? 'Chưa có mẫu'}
        tone='var(--secondary)'
      />
      <StatCard
        icon={HardDrive}
        label='Ổ đĩa cao nhất'
        value={summary?.topDisk ? `${summary.topDisk.value.toFixed(0)}%` : '—'}
        hint={summary?.topDisk?.name ?? 'Chưa có mẫu'}
        tone='var(--accent-purple)'
      />
    </div>
  )
}
