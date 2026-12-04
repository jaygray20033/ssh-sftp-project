import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Loader2, RefreshCw } from 'lucide-react'
import { formatFromNow } from '@lib/format'
import { useAlertsStore } from '../store'
import { useAlertEvents } from '../hooks'

const PAGE_SIZE = 15

const METRIC_LABELS: Record<string, string> = {
  cpu: 'CPU (%)',
  mem: 'RAM (%)',
  disk: 'Ổ đĩa (%)',
  load: 'Load 1m',
  down: 'Mất kết nối',
  http_down: 'HTTP lỗi',
  http_slow: 'HTTP chậm (ms)',
  ssl_expiry: 'Hạn SSL (ngày)'
}

export function AlertEventsTab() {
  const { eventStateFilter, setEventStateFilter, eventsOffset, setEventsOffset } = useAlertsStore()
  const query = useAlertEvents({
    limit: PAGE_SIZE,
    offset: eventsOffset,
    state: eventStateFilter === 'all' ? undefined : eventStateFilter
  })

  const entries = query.data?.entries ?? []
  const total = query.data?.total_count ?? entries.length

  return (
    <div className='space-y-4'>
      <div className='flex items-center gap-2 flex-wrap'>
        {(
          [
            { key: 'all', label: 'Tất cả' },
            { key: 'firing', label: 'Đang cảnh báo' },
            { key: 'resolved', label: 'Đã hồi phục' }
          ] as const
        ).map((item) => (
          <button
            key={item.key}
            onClick={() => setEventStateFilter(item.key)}
            className='px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer'
            style={{
              background: eventStateFilter === item.key ? 'var(--color-primary)' : 'var(--color-surface)',
              color: eventStateFilter === item.key ? '#fff' : 'var(--color-text)',
              border: `1.5px solid ${eventStateFilter === item.key ? 'var(--color-primary)' : 'var(--color-border)'}`
            }}
          >
            {item.label}
          </button>
        ))}
        <span className='flex-1' />
        <button
          onClick={() => void query.refetch()}
          className='flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer'
          style={{ background: 'var(--color-surface)', border: '1.5px solid var(--color-border)' }}
        >
          <RefreshCw size={13} />
          Làm mới
        </button>
      </div>

      {query.isPending ? (
        <div className='flex items-center justify-center gap-2 py-16'>
          <Loader2 size={16} className='animate-spin' />
          <span className='text-sm font-medium' style={{ color: 'var(--color-muted)' }}>
            Đang tải lịch sử cảnh báo...
          </span>
        </div>
      ) : query.isError ? (
        <div
          className='rounded-2xl p-4 text-sm font-semibold'
          style={{ background: 'rgba(239,68,68,0.08)', border: '1.5px solid var(--color-down)' }}
        >
          {query.error instanceof Error ? query.error.message : 'Không tải được sự kiện cảnh báo'}
        </div>
      ) : entries.length === 0 ? (
        <div
          className='rounded-3xl p-10 text-center'
          style={{ background: 'var(--color-surface)', border: '2px solid var(--color-border)' }}
        >
          <p className='text-sm font-bold' style={{ color: 'var(--color-text)' }}>
            Chưa có sự kiện cảnh báo nào
          </p>
          <p className='text-xs mt-1' style={{ color: 'var(--color-muted)' }}>
            Khi chỉ số máy chủ hoặc website vượt ngưỡng, sự kiện sẽ xuất hiện tại đây.
          </p>
        </div>
      ) : (
        <div
          className='rounded-3xl overflow-hidden'
          style={{
            background: 'var(--color-surface)',
            border: '2px solid var(--color-border)',
            boxShadow: 'var(--clay-shadow-md)'
          }}
        >
          <div className='overflow-x-auto'>
            <table className='w-full text-left text-sm'>
              <thead>
                <tr style={{ borderBottom: '1.5px solid var(--color-border)', background: 'var(--color-bg)' }}>
                  <th className='px-4 py-3 text-xs font-extrabold'>Trạng thái</th>
                  <th className='px-4 py-3 text-xs font-extrabold'>Mục tiêu</th>
                  <th className='px-4 py-3 text-xs font-extrabold'>Chỉ số</th>
                  <th className='px-4 py-3 text-xs font-extrabold'>Giá trị / Ngưỡng</th>
                  <th className='px-4 py-3 text-xs font-extrabold'>Bắt đầu</th>
                  <th className='px-4 py-3 text-xs font-extrabold'>Hồi phục</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((ev) => {
                  const isFiring = ev.state === 'firing'
                  return (
                    <tr key={ev.id} style={{ borderBottom: '1px solid var(--color-border)' }}>
                      <td className='px-4 py-3'>
                        <span
                          className='inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold'
                          style={{
                            background: isFiring ? 'rgba(239,68,68,0.12)' : 'rgba(34,197,94,0.12)',
                            color: isFiring ? 'var(--color-down)' : '#16a34a'
                          }}
                        >
                          {isFiring ? <AlertTriangle size={12} /> : <CheckCircle2 size={12} />}
                          {isFiring ? 'Đang cảnh báo' : 'Đã hồi phục'}
                        </span>
                      </td>
                      <td className='px-4 py-3 font-bold'>{ev.hostLabel}</td>
                      <td className='px-4 py-3 text-xs font-semibold'>{METRIC_LABELS[ev.metric] ?? ev.metric}</td>
                      <td className='px-4 py-3 font-mono text-xs'>
                        {ev.value} / {ev.threshold}
                      </td>
                      <td className='px-4 py-3 text-xs' style={{ color: 'var(--color-muted)' }}>
                        {formatFromNow(ev.startedAt)}
                      </td>
                      <td className='px-4 py-3 text-xs' style={{ color: 'var(--color-muted)' }}>
                        {ev.resolvedAt ? formatFromNow(ev.resolvedAt) : '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {total > PAGE_SIZE && (
            <div className='px-4 py-3 flex items-center justify-between text-xs'>
              <span style={{ color: 'var(--color-muted)' }}>
                Hiển thị {eventsOffset + 1}–{Math.min(eventsOffset + entries.length, total)} / {total}
              </span>
              <div className='flex items-center gap-2'>
                <button
                  disabled={eventsOffset === 0}
                  onClick={() => setEventsOffset(Math.max(0, eventsOffset - PAGE_SIZE))}
                  className='p-1.5 rounded-lg disabled:opacity-40 cursor-pointer'
                  style={{ border: '1px solid var(--color-border)' }}
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  disabled={eventsOffset + PAGE_SIZE >= total}
                  onClick={() => setEventsOffset(eventsOffset + PAGE_SIZE)}
                  className='p-1.5 rounded-lg disabled:opacity-40 cursor-pointer'
                  style={{ border: '1px solid var(--color-border)' }}
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
