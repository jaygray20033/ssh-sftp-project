import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, Loader2, RefreshCw, Search, XCircle } from 'lucide-react'
import { systemService } from '@lib/services/system.service'

const QUICK_UNITS = ['sshd', 'nginx', 'docker', 'postgresql', 'pm2-root']

export function HostSystemTab({ hostId }: { hostId: string }) {
  const [unitInput, setUnitInput] = useState('nginx')
  const [queriedUnit, setQueriedUnit] = useState<string | null>(null)

  const snapshot = useQuery({
    queryKey: ['host-system-snapshot', hostId],
    queryFn: () => systemService.getSystemSnapshot(hostId)
  })

  const serviceQuery = useQuery({
    queryKey: ['host-service-status', hostId, queriedUnit],
    queryFn: () => systemService.getServiceStatus(hostId, queriedUnit!),
    enabled: Boolean(queriedUnit),
    retry: false
  })

  const handleCheckUnit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!unitInput.trim()) return
    setQueriedUnit(unitInput.trim())
  }

  const cardStyle = {
    background: 'var(--color-surface)',
    border: '2px solid var(--color-border)',
    boxShadow: 'var(--clay-shadow-sm)'
  }

  return (
    <div className='space-y-5'>
      {/* Service status checker */}
      <div className='rounded-3xl p-5 space-y-3' style={cardStyle}>
        <div className='flex items-center justify-between flex-wrap gap-2'>
          <div>
            <h2 className='text-sm font-extrabold'>Kiểm tra trạng thái dịch vụ (systemd)</h2>
            <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
              Chỉ đọc qua lệnh cố định <span className='font-mono'>systemctl is-active</span>; chỉ chấp nhận ký tự tên
              unit hợp lệ.
            </p>
          </div>
          <div className='flex items-center gap-1.5 flex-wrap'>
            {QUICK_UNITS.map((u) => (
              <button
                key={u}
                type='button'
                onClick={() => {
                  setUnitInput(u)
                  setQueriedUnit(u)
                }}
                className='px-2.5 py-1 rounded-lg text-xs font-mono font-semibold cursor-pointer'
                style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
              >
                {u}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleCheckUnit} className='flex gap-2 flex-wrap'>
          <input
            value={unitInput}
            onChange={(e) => setUnitInput(e.target.value)}
            placeholder='VD: nginx.service'
            className='flex-1 min-w-48 px-3 py-2 rounded-xl text-sm font-mono'
            style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
          />
          <button
            type='submit'
            disabled={serviceQuery.isFetching}
            className='flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50'
            style={{ background: 'var(--cta)', border: '1.5px solid var(--text)' }}
          >
            {serviceQuery.isFetching ? <Loader2 size={14} className='animate-spin' /> : <Search size={14} />}
            Kiểm tra
          </button>
        </form>

        {serviceQuery.isError && (
          <div
            className='rounded-xl px-3 py-2 text-xs font-semibold'
            style={{
              background: 'rgba(239,68,68,0.08)',
              border: '1px solid var(--color-down)',
              color: 'var(--color-down)'
            }}
          >
            {serviceQuery.error instanceof Error
              ? serviceQuery.error.message
              : 'Tên unit không hợp lệ hoặc không thể kiểm tra'}
          </div>
        )}

        {serviceQuery.data && !serviceQuery.isError && (
          <div
            className='rounded-xl px-3.5 py-2.5 flex items-center gap-2 text-xs font-bold'
            style={{
              background: serviceQuery.data.active ? 'rgba(34,197,94,0.1)' : 'var(--color-bg)',
              border: '1px solid var(--color-border)'
            }}
          >
            {serviceQuery.data.active ? (
              <CheckCircle2 size={15} style={{ color: '#16a34a' }} />
            ) : (
              <XCircle size={15} style={{ color: 'var(--color-down)' }} />
            )}
            <span className='font-mono'>{serviceQuery.data.unit}</span>:
            <span>{!serviceQuery.data.available ? 'Máy chủ không dùng systemd' : serviceQuery.data.status}</span>
          </div>
        )}
      </div>

      {/* Snapshot header */}
      <div className='flex items-center justify-between'>
        <span className='text-xs font-bold uppercase tracking-wider' style={{ color: 'var(--color-muted)' }}>
          Tiến trình · Cổng lắng nghe · Docker
        </span>
        <button
          onClick={() => void snapshot.refetch()}
          disabled={snapshot.isFetching}
          className='flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer'
          style={{ background: 'var(--color-surface)', border: '1.5px solid var(--color-border)' }}
        >
          <RefreshCw size={13} className={snapshot.isFetching ? 'animate-spin' : ''} />
          Làm mới
        </button>
      </div>

      {snapshot.isPending ? (
        <div className='flex items-center justify-center gap-2 py-16'>
          <Loader2 size={16} className='animate-spin' />
          <span className='text-sm' style={{ color: 'var(--color-muted)' }}>
            Đang thu thập thông tin hệ thống qua SSH...
          </span>
        </div>
      ) : snapshot.isError ? (
        <div
          className='rounded-2xl p-4 text-sm font-semibold'
          style={{ background: 'rgba(239,68,68,0.08)', border: '1.5px solid var(--color-down)' }}
        >
          {snapshot.error instanceof Error ? snapshot.error.message : 'Không đọc được thông tin hệ thống'}
        </div>
      ) : (
        <div className='space-y-5'>
          {/* Processes */}
          <div className='rounded-3xl overflow-hidden' style={cardStyle}>
            <div
              className='px-4 py-3 font-extrabold text-sm'
              style={{ borderBottom: '1.5px solid var(--color-border)' }}
            >
              Top tiến trình ({snapshot.data.processes.length})
            </div>
            <div className='overflow-x-auto max-h-80'>
              <table className='w-full text-left text-xs'>
                <thead>
                  <tr style={{ background: 'var(--color-bg)', borderBottom: '1px solid var(--color-border)' }}>
                    <th className='px-4 py-2.5 font-bold'>PID</th>
                    <th className='px-4 py-2.5 font-bold'>User</th>
                    <th className='px-4 py-2.5 font-bold'>CPU %</th>
                    <th className='px-4 py-2.5 font-bold'>RAM %</th>
                    <th className='px-4 py-2.5 font-bold'>Lệnh</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.data.processes.map((proc) => (
                    <tr key={`${proc.pid}-${proc.command}`} style={{ borderBottom: '1px solid var(--color-border)' }}>
                      <td className='px-4 py-2 font-mono'>{proc.pid}</td>
                      <td className='px-4 py-2 font-mono'>{proc.user}</td>
                      <td className='px-4 py-2 font-mono'>{proc.cpuPercent != null ? `${proc.cpuPercent}%` : '—'}</td>
                      <td className='px-4 py-2 font-mono'>{proc.memPercent != null ? `${proc.memPercent}%` : '—'}</td>
                      <td className='px-4 py-2 font-mono truncate max-w-xs'>{proc.command}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Listening ports */}
          <div className='rounded-3xl overflow-hidden' style={cardStyle}>
            <div
              className='px-4 py-3 font-extrabold text-sm'
              style={{ borderBottom: '1.5px solid var(--color-border)' }}
            >
              Cổng đang lắng nghe ({snapshot.data.ports.length})
            </div>
            {snapshot.data.ports.length === 0 ? (
              <p className='p-4 text-xs' style={{ color: 'var(--color-muted)' }}>
                Không phát hiện cổng TCP LISTEN nào.
              </p>
            ) : (
              <div className='overflow-x-auto'>
                <table className='w-full text-left text-xs'>
                  <thead>
                    <tr style={{ background: 'var(--color-bg)', borderBottom: '1px solid var(--color-border)' }}>
                      <th className='px-4 py-2.5 font-bold'>Giao thức</th>
                      <th className='px-4 py-2.5 font-bold'>Địa chỉ cục bộ</th>
                      <th className='px-4 py-2.5 font-bold'>Cổng</th>
                      <th className='px-4 py-2.5 font-bold'>Peer</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snapshot.data.ports.map((p, idx) => (
                      <tr key={`${p.localAddress}-${idx}`} style={{ borderBottom: '1px solid var(--color-border)' }}>
                        <td className='px-4 py-2 font-mono uppercase'>{p.proto}</td>
                        <td className='px-4 py-2 font-mono'>{p.localAddress}</td>
                        <td className='px-4 py-2 font-mono font-bold'>{p.port ?? '—'}</td>
                        <td className='px-4 py-2 font-mono'>{p.peerAddress}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Docker containers */}
          <div className='rounded-3xl overflow-hidden' style={cardStyle}>
            <div
              className='px-4 py-3 font-extrabold text-sm'
              style={{ borderBottom: '1.5px solid var(--color-border)' }}
            >
              Docker Containers
            </div>
            {!snapshot.data.docker.available ? (
              <p className='p-4 text-xs' style={{ color: 'var(--color-muted)' }}>
                Docker chưa được cài đặt hoặc user SSH không có quyền đọc Docker socket.
              </p>
            ) : snapshot.data.docker.containers.length === 0 ? (
              <p className='p-4 text-xs' style={{ color: 'var(--color-muted)' }}>
                Không có container nào đang chạy.
              </p>
            ) : (
              <div className='overflow-x-auto'>
                <table className='w-full text-left text-xs'>
                  <thead>
                    <tr style={{ background: 'var(--color-bg)', borderBottom: '1px solid var(--color-border)' }}>
                      <th className='px-4 py-2.5 font-bold'>ID</th>
                      <th className='px-4 py-2.5 font-bold'>Tên</th>
                      <th className='px-4 py-2.5 font-bold'>Image</th>
                      <th className='px-4 py-2.5 font-bold'>Trạng thái</th>
                      <th className='px-4 py-2.5 font-bold'>Ports</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snapshot.data.docker.containers.map((c) => (
                      <tr key={c.id} style={{ borderBottom: '1px solid var(--color-border)' }}>
                        <td className='px-4 py-2 font-mono'>{c.id}</td>
                        <td className='px-4 py-2 font-bold'>{c.name}</td>
                        <td className='px-4 py-2 font-mono'>{c.image}</td>
                        <td className='px-4 py-2'>{c.status}</td>
                        <td className='px-4 py-2 font-mono truncate max-w-xs'>{c.ports || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
