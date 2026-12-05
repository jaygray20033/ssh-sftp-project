import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Folder, Loader2, RefreshCw, SquareTerminal } from 'lucide-react'
import type { HostStatus, MetricPoint, MetricsRange } from '@lib/types'
import { formatFromNow, formatUptime } from '@lib/format'
import { MetricChart } from './components/MetricChart'
import { HostSystemTab } from './components/HostSystemTab'
import { HostLogsTab } from './components/HostLogsTab'
import { HostNginxTab } from './components/HostNginxTab'
import { HostCronTab } from './components/HostCronTab'
import { HostProvisionTab } from './components/HostProvisionTab'
import { useHostDetail } from './hooks'

const RANGES: MetricsRange[] = ['1h', '6h', '24h', '7d']

const statusStyle: Record<HostStatus, { label: string; color: string; bg: string }> = {
  up: { label: 'Đang chạy', color: '#22c55e', bg: 'rgba(34,197,94,0.1)' },
  down: { label: 'Mất kết nối', color: 'var(--color-down)', bg: 'rgba(239,68,68,0.1)' },
  unknown: { label: 'Chưa kiểm tra', color: 'var(--color-muted)', bg: 'var(--color-bg)' }
}

// Leave a gap instead of drawing a line through missing values.
const num = (value: number | null) => (value === null ? null : value)

// Network counters are cumulative: chart bytes/second between two points.
const toNetworkRows = (points: MetricPoint[]) =>
  points.map((point, index) => {
    const previous = points[index - 1]
    const seconds = previous
      ? (new Date(point.collectedAt).getTime() - new Date(previous.collectedAt).getTime()) / 1000
      : 0
    const rate = (current: number | null, before: number | null | undefined) => {
      if (current === null || before === null || before === undefined || seconds <= 0) return null
      return Math.max(0, Math.round((current - before) / seconds / 1024))
    }
    return {
      collectedAt: point.collectedAt,
      rxKbps: rate(point.netRxBytes, previous?.netRxBytes),
      txKbps: rate(point.netTxBytes, previous?.netTxBytes)
    }
  })

export default function HostDetailPage() {
  const { hostId = '' } = useParams()
  const navigate = useNavigate()
  const [activeTab, setActiveTab] = useState<'metrics' | 'system' | 'logs' | 'nginx' | 'cron' | 'provision'>('metrics')
  const { host, series, latest, range, setRange, refreshAll } = useHostDetail(hostId)

  const points = useMemo(() => series.data?.points ?? [], [series.data])
  const current = latest.data?.metrics ?? null
  const status = latest.data?.status ?? host.data?.status ?? 'unknown'
  const statusInfo = statusStyle[status]
  const longRange = range === '24h' || range === '7d'

  const cpuData = useMemo(
    () => points.map((point) => ({ collectedAt: point.collectedAt, cpuPercent: num(point.cpuPercent) })),
    [points]
  )
  const ramData = useMemo(
    () =>
      points.map((point) => ({
        collectedAt: point.collectedAt,
        memUsedMb: num(point.memUsedMb),
        memTotalMb: num(point.memTotalMb)
      })),
    [points]
  )
  const diskData = useMemo(
    () => points.map((point) => ({ collectedAt: point.collectedAt, diskUsedPercent: num(point.diskUsedPercent) })),
    [points]
  )
  const loadData = useMemo(
    () =>
      points.map((point) => ({
        collectedAt: point.collectedAt,
        load1: num(point.load1),
        load5: num(point.load5),
        load15: num(point.load15)
      })),
    [points]
  )
  const netData = useMemo(() => toNetworkRows(points), [points])

  const iconButton =
    'w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
  const iconStyle = {
    background: 'var(--color-bg)',
    border: '1.5px solid var(--color-border)',
    color: 'var(--color-text)'
  }

  return (
    <div className='space-y-5'>
      <button
        onClick={() => navigate('/hosts')}
        className='flex items-center gap-1.5 text-xs font-bold cursor-pointer'
        style={{ color: 'var(--color-muted)' }}
      >
        <ArrowLeft size={14} />
        Danh sách host
      </button>

      {host.isLoading ? (
        <div className='flex items-center justify-center gap-2 py-24'>
          <Loader2 size={16} className='animate-spin' />
          <span className='text-sm font-medium' style={{ color: 'var(--color-muted)' }}>
            Đang tải host...
          </span>
        </div>
      ) : host.isError || !host.data ? (
        <div
          className='rounded-2xl p-5 flex flex-wrap items-center gap-3'
          style={{ background: 'rgba(239,68,68,0.08)', border: '1.5px solid var(--color-down)' }}
        >
          <span className='flex-1 min-w-40 text-sm font-semibold' style={{ color: 'var(--color-text)' }}>
            {host.error instanceof Error ? host.error.message : 'Không tải được thông tin host'}
          </span>
          <button
            onClick={() => void host.refetch()}
            className='px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer'
            style={iconStyle}
          >
            Thử lại
          </button>
          <button
            onClick={() => navigate('/hosts')}
            className='px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer'
            style={iconStyle}
          >
            Về danh sách
          </button>
        </div>
      ) : (
        <>
          <div
            className='rounded-3xl p-5 flex flex-col lg:flex-row lg:items-center gap-4'
            style={{
              background: 'var(--color-surface)',
              border: '2px solid var(--color-border)',
              boxShadow: 'var(--clay-shadow-md)'
            }}
          >
            <div className='flex-1 min-w-0'>
              <div className='flex items-center gap-2 flex-wrap'>
                <h1 className='text-2xl font-extrabold' style={{ color: 'var(--color-text)' }}>
                  {host.data.name}
                </h1>
                <span
                  className='inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg'
                  style={{ background: statusInfo.bg, color: statusInfo.color }}
                >
                  <span className='w-2 h-2 rounded-full' style={{ background: statusInfo.color }} />
                  {statusInfo.label}
                </span>
              </div>
              <p className='text-xs mt-1 font-mono truncate' style={{ color: 'var(--color-muted)' }}>
                {host.data.username}@{host.data.hostname}:{host.data.port}
              </p>
              <p className='text-xs mt-1' style={{ color: 'var(--color-muted)' }}>
                Kiểm tra gần nhất: {formatFromNow(latest.data?.lastCheckedAt ?? host.data.lastCheckedAt)}
                {current?.uptimeSec != null && ` · Uptime ${formatUptime(current.uptimeSec)}`}
                {series.data && ` · ${series.data.sampleCount} mẫu`}
              </p>
            </div>

            <div className='flex items-center gap-2 flex-wrap'>
              <button
                onClick={() => navigate(`/terminal?host=${host.data!.id}`)}
                className='flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-white cursor-pointer'
                style={{
                  background: 'var(--cta)',
                  border: '1.5px solid var(--text)',
                  boxShadow: '2px 2px 0 var(--text)'
                }}
              >
                <SquareTerminal size={14} />
                Terminal
              </button>
              <button
                onClick={() => navigate(`/files/${host.data!.id}`)}
                className='flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer'
                style={iconStyle}
              >
                <Folder size={14} />
                Files
              </button>
              <button onClick={refreshAll} title='Làm mới' className={iconButton} style={iconStyle}>
                <RefreshCw size={14} />
              </button>
            </div>
          </div>

          <div
            className='flex gap-1 p-1 rounded-2xl w-fit flex-wrap'
            style={{
              background: 'var(--color-surface)',
              border: '2px solid var(--color-border)',
              boxShadow: 'var(--clay-shadow-sm)'
            }}
          >
            {(
              [
                { key: 'metrics', label: 'Giám sát' },
                { key: 'system', label: 'Hệ thống' },
                { key: 'logs', label: 'Xem log' },
                { key: 'nginx', label: 'Nginx & HTTPS' },
                { key: 'cron', label: 'Cron Jobs' },
                { key: 'provision', label: 'Khởi tạo Server' }
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className='px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer'
                style={
                  activeTab === tab.key
                    ? { background: 'var(--cta)', color: '#fff', boxShadow: 'var(--clay-shadow-btn)' }
                    : { color: 'var(--color-muted)' }
                }
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'system' ? (
            <HostSystemTab hostId={host.data.id} />
          ) : activeTab === 'logs' ? (
            <HostLogsTab hostId={host.data.id} />
          ) : activeTab === 'nginx' ? (
            <HostNginxTab hostId={host.data.id} />
          ) : activeTab === 'cron' ? (
            <HostCronTab hostId={host.data.id} />
          ) : activeTab === 'provision' ? (
            <HostProvisionTab hostId={host.data.id} />
          ) : (
            <>
              <div className='flex items-center gap-2 flex-wrap'>
                <span
                  className='text-[10px] font-bold uppercase tracking-widest'
                  style={{ color: 'var(--color-muted)' }}
                >
                  Khoảng thời gian
                </span>
                {RANGES.map((item) => (
                  <button
                    key={item}
                    onClick={() => setRange(item)}
                    className='px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors'
                    style={{
                      background: range === item ? 'var(--color-primary)' : 'var(--color-surface)',
                      color: range === item ? '#fff' : 'var(--color-text)',
                      border: `1.5px solid ${range === item ? 'var(--color-primary)' : 'var(--color-border)'}`
                    }}
                  >
                    {item}
                  </button>
                ))}
                <span className='flex-1' />
                <span className='text-[11px] flex items-center gap-1' style={{ color: 'var(--color-muted)' }}>
                  <RefreshCw size={11} />
                  Tự làm mới mỗi 30 giây
                </span>
              </div>

              {series.isError ? (
                <div
                  className='rounded-2xl p-4 flex flex-wrap items-center gap-3 text-sm font-semibold'
                  style={{
                    background: 'rgba(239,68,68,0.08)',
                    border: '1.5px solid var(--color-down)',
                    color: 'var(--color-text)'
                  }}
                >
                  <span className='flex-1 min-w-40'>
                    {series.error instanceof Error ? series.error.message : 'Không đọc được metrics'}
                  </span>
                  <button
                    onClick={() => void series.refetch()}
                    className='px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer'
                    style={iconStyle}
                  >
                    Thử lại
                  </button>
                </div>
              ) : series.isPending ? (
                <div className='flex items-center justify-center gap-2 py-16'>
                  <Loader2 size={16} className='animate-spin' />
                  <span className='text-sm font-medium' style={{ color: 'var(--color-muted)' }}>
                    Đang tải metrics...
                  </span>
                </div>
              ) : (
                <>
                  <div className='grid gap-4 xl:grid-cols-2'>
                    <MetricChart
                      title='CPU'
                      hint={current?.cpuPercent != null ? `${current.cpuPercent.toFixed(1)}%` : undefined}
                      data={cpuData}
                      series={[{ key: 'cpuPercent', label: 'CPU %', color: '#22c55e' }]}
                      unit='%'
                      max={100}
                      longRange={longRange}
                    />
                    <MetricChart
                      title='RAM'
                      hint={
                        current?.memUsedMb != null
                          ? `${Math.round(current.memUsedMb)} / ${Math.round(current.memTotalMb ?? 0)} MB`
                          : undefined
                      }
                      data={ramData}
                      series={[
                        { key: 'memUsedMb', label: 'Đã dùng (MB)', color: '#3b82f6' },
                        { key: 'memTotalMb', label: 'Tổng (MB)', color: '#94a3b8' }
                      ]}
                      unit='MB'
                      longRange={longRange}
                    />
                    <MetricChart
                      title='Ổ đĩa'
                      hint={current?.diskUsedPercent != null ? `${current.diskUsedPercent.toFixed(1)}%` : undefined}
                      data={diskData}
                      series={[{ key: 'diskUsedPercent', label: 'Disk %', color: '#f59e0b' }]}
                      unit='%'
                      max={100}
                      longRange={longRange}
                    />
                    <MetricChart
                      title='Load average'
                      hint={current?.load1 != null ? current.load1.toFixed(2) : undefined}
                      data={loadData}
                      series={[
                        { key: 'load1', label: '1 phút', color: '#a855f7' },
                        { key: 'load5', label: '5 phút', color: '#ec4899' },
                        { key: 'load15', label: '15 phút', color: '#14b8a6' }
                      ]}
                      longRange={longRange}
                    />
                    <div className='xl:col-span-2'>
                      <MetricChart
                        title='Mạng'
                        hint='KB/s (chênh lệch bộ đếm)'
                        data={netData}
                        series={[
                          { key: 'rxKbps', label: 'Nhận', color: '#0ea5e9' },
                          { key: 'txKbps', label: 'Gửi', color: '#f97316' }
                        ]}
                        unit='KB/s'
                        longRange={longRange}
                        emptyLabel='Chưa đủ hai mẫu để tính tốc độ mạng.'
                      />
                    </div>
                  </div>

                  {points.length === 0 && (
                    <p className='text-xs text-center' style={{ color: 'var(--color-muted)' }}>
                      Host chưa gửi mẫu nào trong {range}. Bật METRICS_ENABLED và kiểm tra host key đã tin tưởng.
                    </p>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}
