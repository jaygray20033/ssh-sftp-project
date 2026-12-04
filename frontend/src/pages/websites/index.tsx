import { useState } from 'react'
import { CheckCircle2, Globe, Loader2, Pencil, Play, Plus, ShieldAlert, Trash2, XCircle } from 'lucide-react'
import { ModalCloseBtn, ModalOverlay } from '@components/ui/Modal'
import { formatFromNow } from '@lib/format'
import type { HttpMonitor } from '@lib/types'
import {
  useCheckHttpMonitor,
  useCreateHttpMonitor,
  useDeleteHttpMonitor,
  useHttpMonitors,
  useUpdateHttpMonitor
} from './hooks'

export default function WebsitesPage() {
  const monitorsQuery = useHttpMonitors()
  const createMut = useCreateHttpMonitor()
  const updateMut = useUpdateHttpMonitor()
  const deleteMut = useDeleteHttpMonitor()
  const checkMut = useCheckHttpMonitor()

  const [modalMonitor, setModalMonitor] = useState<HttpMonitor | 'new' | null>(null)
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [intervalSec, setIntervalSec] = useState(60)
  const [expectedStatus, setExpectedStatus] = useState(200)
  const [timeoutMs, setTimeoutMs] = useState(5000)
  const [slowThresholdMs, setSlowThresholdMs] = useState(2000)

  const monitors = monitorsQuery.data ?? []
  const upCount = monitors.filter((m) => m.lastStatus === 'up').length
  const downCount = monitors.filter((m) => m.lastStatus === 'down').length
  const sslExpiringCount = monitors.filter((m) => m.sslDaysRemaining !== null && m.sslDaysRemaining < 14).length

  const openNew = () => {
    setName('')
    setUrl('https://')
    setIntervalSec(60)
    setExpectedStatus(200)
    setTimeoutMs(5000)
    setSlowThresholdMs(2000)
    setModalMonitor('new')
  }

  const openEdit = (m: HttpMonitor) => {
    setName(m.name)
    setUrl(m.url)
    setIntervalSec(m.intervalSec)
    setExpectedStatus(m.expectedStatus)
    setTimeoutMs(m.timeoutMs)
    setSlowThresholdMs(m.slowThresholdMs)
    setModalMonitor(m)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const payload = {
      name: name.trim() || undefined,
      url: url.trim(),
      intervalSec: Number(intervalSec),
      expectedStatus: Number(expectedStatus),
      timeoutMs: Number(timeoutMs),
      slowThresholdMs: Number(slowThresholdMs)
    }
    if (modalMonitor === 'new') {
      await createMut.mutateAsync(payload)
    } else if (modalMonitor) {
      await updateMut.mutateAsync({ id: modalMonitor.id, body: payload })
    }
    setModalMonitor(null)
  }

  return (
    <div className='space-y-6'>
      <div className='flex items-center justify-between flex-wrap gap-3'>
        <div>
          <h1 className='text-2xl font-extrabold' style={{ color: 'var(--color-text)' }}>
            Website & Chứng chỉ SSL
          </h1>
          <p className='text-sm mt-0.5 font-medium' style={{ color: 'var(--color-muted)' }}>
            Theo dõi trạng thái HTTP, độ trễ phản hồi và cảnh báo khi SSL còn dưới 14 ngày
          </p>
        </div>

        <button
          onClick={openNew}
          className='flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer'
          style={{
            background: 'var(--cta)',
            border: '1.5px solid var(--text)',
            boxShadow: '2px 2px 0 var(--text)'
          }}
        >
          <Plus size={15} />
          Thêm website
        </button>
      </div>

      {/* Summary cards */}
      <div className='grid grid-cols-2 lg:grid-cols-4 gap-3'>
        {[
          { label: 'Tổng website', value: monitors.length, color: 'var(--color-text)' },
          { label: 'Đang hoạt động', value: upCount, color: '#16a34a' },
          { label: 'Gặp sự cố', value: downCount, color: 'var(--color-down)' },
          { label: 'SSL < 14 ngày', value: sslExpiringCount, color: '#d97706' }
        ].map((card) => (
          <div
            key={card.label}
            className='rounded-2xl p-4'
            style={{
              background: 'var(--color-surface)',
              border: '2px solid var(--color-border)',
              boxShadow: 'var(--clay-shadow-sm)'
            }}
          >
            <p className='text-xs font-bold' style={{ color: 'var(--color-muted)' }}>
              {card.label}
            </p>
            <p className='text-2xl font-extrabold mt-1' style={{ color: card.color }}>
              {card.value}
            </p>
          </div>
        ))}
      </div>

      {monitorsQuery.isPending ? (
        <div className='flex items-center justify-center gap-2 py-16'>
          <Loader2 size={16} className='animate-spin' />
          <span className='text-sm'>Đang tải danh sách website...</span>
        </div>
      ) : monitors.length === 0 ? (
        <div
          className='rounded-3xl p-12 text-center space-y-2'
          style={{ background: 'var(--color-surface)', border: '2px solid var(--color-border)' }}
        >
          <Globe size={28} className='mx-auto' style={{ color: 'var(--color-muted)' }} />
          <p className='text-sm font-bold'>Chưa theo dõi website nào</p>
          <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
            Thêm URL HTTPS để theo dõi uptime, tốc độ phản hồi và ngày hết hạn chứng chỉ TLS/SSL.
          </p>
        </div>
      ) : (
        <div className='grid gap-3'>
          {monitors.map((m) => {
            const isUp = m.lastStatus === 'up'
            const isDown = m.lastStatus === 'down'
            const sslUrgent = m.sslDaysRemaining !== null && m.sslDaysRemaining < 14
            const sslSoon = m.sslDaysRemaining !== null && m.sslDaysRemaining >= 14 && m.sslDaysRemaining < 30

            return (
              <div
                key={m.id}
                className='rounded-2xl p-4 flex flex-wrap items-center gap-4'
                style={{
                  background: 'var(--color-surface)',
                  border: '2px solid var(--color-border)',
                  boxShadow: 'var(--clay-shadow-sm)'
                }}
              >
                <div className='flex-1 min-w-56'>
                  <div className='flex items-center gap-2 flex-wrap'>
                    <span className='font-extrabold text-sm'>{m.name}</span>
                    <span
                      className='inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-bold'
                      style={{
                        background: isUp ? 'rgba(34,197,94,0.12)' : isDown ? 'rgba(239,68,68,0.12)' : 'var(--color-bg)',
                        color: isUp ? '#16a34a' : isDown ? 'var(--color-down)' : 'var(--color-muted)'
                      }}
                    >
                      {isUp ? <CheckCircle2 size={12} /> : isDown ? <XCircle size={12} /> : null}
                      {isUp ? 'Hoạt động' : isDown ? 'Sự cố' : 'Chưa kiểm tra'}
                    </span>

                    {m.sslDaysRemaining !== null && (
                      <span
                        className='inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-bold'
                        style={{
                          background: sslUrgent
                            ? 'rgba(239,68,68,0.12)'
                            : sslSoon
                              ? 'rgba(245,158,11,0.14)'
                              : 'rgba(34,197,94,0.1)',
                          color: sslUrgent ? 'var(--color-down)' : sslSoon ? '#d97706' : '#16a34a'
                        }}
                      >
                        {sslUrgent && <ShieldAlert size={12} />}
                        SSL còn {m.sslDaysRemaining} ngày
                      </span>
                    )}
                  </div>

                  <p className='text-xs font-mono mt-1 truncate' style={{ color: 'var(--color-muted)' }}>
                    {m.url}
                  </p>
                  <p className='text-xs mt-1' style={{ color: 'var(--color-muted)' }}>
                    Mã HTTP: <strong>{m.statusCode ?? '—'}</strong> (kỳ vọng {m.expectedStatus}){' · '}Phản hồi:{' '}
                    <strong>{m.responseMs != null ? `${m.responseMs} ms` : '—'}</strong>
                    {m.sslExpiresAt && ` · Hết hạn SSL: ${new Date(m.sslExpiresAt).toLocaleDateString('vi-VN')}`}
                    {' · '}Kiểm tra: {formatFromNow(m.lastCheckedAt)}
                  </p>
                  {m.lastError && (
                    <p className='text-xs mt-1 font-semibold' style={{ color: 'var(--color-down)' }}>
                      Lỗi: {m.lastError}
                    </p>
                  )}
                </div>

                <div className='flex items-center gap-2 flex-wrap'>
                  <button
                    onClick={() => checkMut.mutate(m.id)}
                    disabled={checkMut.isPending && checkMut.variables === m.id}
                    className='flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50'
                    style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                  >
                    {checkMut.isPending && checkMut.variables === m.id ? (
                      <Loader2 size={13} className='animate-spin' />
                    ) : (
                      <Play size={13} />
                    )}
                    Kiểm tra ngay
                  </button>
                  <button
                    onClick={() => updateMut.mutate({ id: m.id, body: { enabled: !m.enabled } })}
                    className='px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer'
                    style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                  >
                    {m.enabled ? 'Tắt' : 'Bật'}
                  </button>
                  <button
                    onClick={() => openEdit(m)}
                    aria-label='Sửa website'
                    className='p-2 rounded-xl cursor-pointer'
                    style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    onClick={() => {
                      if (window.confirm(`Xoá theo dõi website "${m.name}"?`)) {
                        deleteMut.mutate(m.id)
                      }
                    }}
                    aria-label='Xoá website'
                    className='p-2 rounded-xl cursor-pointer'
                    style={{
                      background: 'rgba(239,68,68,0.08)',
                      border: '1.5px solid var(--color-down)',
                      color: 'var(--color-down)'
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {modalMonitor && (
        <ModalOverlay onClose={() => setModalMonitor(null)}>
          <form
            onSubmit={(e) => void handleSave(e)}
            className='w-full max-w-md rounded-3xl p-6 space-y-4'
            style={{
              background: 'var(--color-surface)',
              border: '2px solid var(--text)',
              boxShadow: '6px 6px 0 var(--text)'
            }}
          >
            <div className='flex items-center justify-between'>
              <h2 className='text-lg font-extrabold'>
                {modalMonitor === 'new' ? 'Thêm website giám sát' : 'Sửa cấu hình website'}
              </h2>
              <ModalCloseBtn onClose={() => setModalMonitor(null)} />
            </div>

            <div className='space-y-3 text-sm'>
              <div>
                <label className='block text-xs font-bold mb-1'>Tên hiển thị (tuỳ chọn)</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder='VD: Cổng khách hàng'
                  className='w-full px-3 py-2 rounded-xl text-sm'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                />
              </div>

              <div>
                <label className='block text-xs font-bold mb-1'>URL cần theo dõi</label>
                <input
                  type='url'
                  required
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder='https://example.com'
                  className='w-full px-3 py-2 rounded-xl text-sm font-mono'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                />
              </div>

              <div className='grid grid-cols-2 gap-3'>
                <div>
                  <label className='block text-xs font-bold mb-1'>Chu kỳ kiểm tra (giây)</label>
                  <input
                    type='number'
                    min={15}
                    required
                    value={intervalSec}
                    onChange={(e) => setIntervalSec(Number(e.target.value))}
                    className='w-full px-3 py-2 rounded-xl text-sm'
                    style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                  />
                </div>
                <div>
                  <label className='block text-xs font-bold mb-1'>Mã HTTP kỳ vọng</label>
                  <input
                    type='number'
                    min={100}
                    max={599}
                    required
                    value={expectedStatus}
                    onChange={(e) => setExpectedStatus(Number(e.target.value))}
                    className='w-full px-3 py-2 rounded-xl text-sm'
                    style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                  />
                </div>
              </div>

              <div className='grid grid-cols-2 gap-3'>
                <div>
                  <label className='block text-xs font-bold mb-1'>Timeout (ms)</label>
                  <input
                    type='number'
                    min={1000}
                    max={30000}
                    required
                    value={timeoutMs}
                    onChange={(e) => setTimeoutMs(Number(e.target.value))}
                    className='w-full px-3 py-2 rounded-xl text-sm'
                    style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                  />
                </div>
                <div>
                  <label className='block text-xs font-bold mb-1'>Ngưỡng chậm (ms)</label>
                  <input
                    type='number'
                    min={100}
                    max={30000}
                    required
                    value={slowThresholdMs}
                    onChange={(e) => setSlowThresholdMs(Number(e.target.value))}
                    className='w-full px-3 py-2 rounded-xl text-sm'
                    style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                  />
                </div>
              </div>
            </div>

            <div className='flex justify-end gap-2 pt-2'>
              <button
                type='button'
                onClick={() => setModalMonitor(null)}
                className='px-4 py-2 rounded-xl text-xs font-bold cursor-pointer'
                style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
              >
                Huỷ
              </button>
              <button
                type='submit'
                disabled={createMut.isPending || updateMut.isPending}
                className='px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50'
                style={{ background: 'var(--cta)', border: '1.5px solid var(--text)' }}
              >
                Lưu cấu hình
              </button>
            </div>
          </form>
        </ModalOverlay>
      )}
    </div>
  )
}
