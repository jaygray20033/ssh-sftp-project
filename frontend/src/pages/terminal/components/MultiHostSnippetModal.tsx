import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { CheckCircle2, Loader2, Play, Server, ShieldAlert, X, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { ApiError, hostsService, snippetsService } from '@lib/api'
import type { MultiHostSnippetRunResponse, Snippet } from '@lib/types'

interface MultiHostSnippetModalProps {
  snippet: Snippet
  onClose: () => void
}

export function MultiHostSnippetModal({ snippet, onClose }: MultiHostSnippetModalProps) {
  const [selectedHostIds, setSelectedHostIds] = useState<string[]>([])
  const [timeoutSec, setTimeoutSec] = useState<number>(30)
  const [confirmed, setConfirmed] = useState<boolean>(false)
  const [runResult, setRunResult] = useState<MultiHostSnippetRunResponse | null>(null)

  const hostsQuery = useQuery({
    queryKey: ['hosts', 'multi-snippet-picker'],
    queryFn: () => hostsService.getHosts({ limit: 100, offset: 0 })
  })

  const runMut = useMutation({
    mutationFn: () =>
      snippetsService.runSnippetAcrossHosts(snippet.id, {
        hostIds: selectedHostIds,
        timeoutSec,
        confirmed: true
      }),
    onSuccess: (res) => {
      setRunResult(res)
      const okCount = res.results.filter((r) => r.ok).length
      toast.success(`Hoàn tất trên ${res.results.length} host (${okCount} thành công).`)
    },
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Chạy snippet nhiều host thất bại.')
    }
  })

  const hosts = hostsQuery.data?.entries ?? []

  const toggleHost = (id: string) => {
    setSelectedHostIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id)
      if (prev.length >= 10) {
        toast.warning('Chỉ chọn tối đa 10 host mỗi lượt chạy.')
        return prev
      }
      return [...prev, id]
    })
  }

  return (
    <div className='fixed inset-0 z-50 flex items-center justify-center p-4'>
      <div
        className='absolute inset-0'
        style={{ background: 'rgba(15,23,42,0.55)', backdropFilter: 'blur(2px)' }}
        onClick={onClose}
      />
      <div
        className='relative z-10 w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl p-6 space-y-4'
        style={{
          background: 'var(--color-surface)',
          border: '2.5px solid var(--text)',
          boxShadow: 'var(--clay-shadow-md)'
        }}
      >
        <div className='flex items-start justify-between gap-3'>
          <div>
            <h2 className='text-lg font-extrabold'>Chạy Snippet trên nhiều Host cùng lúc</h2>
            <p
              className='text-xs font-mono mt-1 px-2.5 py-1 rounded-lg inline-block'
              style={{ background: 'var(--color-bg)' }}
            >
              {snippet.name}: {snippet.command}
            </p>
          </div>
          <button
            type='button'
            onClick={onClose}
            className='w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer'
            style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
          >
            <X size={16} />
          </button>
        </div>

        <div className='space-y-2'>
          <div className='flex items-center justify-between text-xs font-bold'>
            <span>Chọn máy chủ đích ({selectedHostIds.length}/10 host)</span>
            <div className='flex items-center gap-2'>
              <label>Timeout mỗi host (giây):</label>
              <input
                type='number'
                min={5}
                max={60}
                value={timeoutSec}
                onChange={(e) => setTimeoutSec(Math.min(60, Math.max(5, Number(e.target.value) || 30)))}
                className='w-16 px-2 py-1 rounded-lg font-mono text-center'
                style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
              />
            </div>
          </div>

          {hostsQuery.isLoading ? (
            <div className='py-6 flex items-center justify-center gap-2 text-xs'>
              <Loader2 size={14} className='animate-spin' /> Đang tải danh sách host...
            </div>
          ) : hosts.length === 0 ? (
            <p className='text-xs py-4' style={{ color: 'var(--color-muted)' }}>
              Chưa có host nào.
            </p>
          ) : (
            <div className='grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1'>
              {hosts.map((h) => {
                const checked = selectedHostIds.includes(h.id)
                return (
                  <label
                    key={h.id}
                    className='flex items-center gap-2.5 p-2.5 rounded-xl text-xs cursor-pointer'
                    style={{
                      background: checked ? 'var(--color-primary-light)' : 'var(--color-bg)',
                      border: `1.5px solid ${checked ? 'var(--color-primary)' : 'var(--color-border)'}`
                    }}
                  >
                    <input type='checkbox' checked={checked} onChange={() => toggleHost(h.id)} />
                    <Server size={14} className='shrink-0' />
                    <div className='min-w-0 flex-1'>
                      <p className='font-bold truncate'>{h.name}</p>
                      <p className='font-mono text-[11px] truncate' style={{ color: 'var(--color-muted)' }}>
                        {h.username}@{h.hostname}:{h.port}
                      </p>
                    </div>
                  </label>
                )
              })}
            </div>
          )}
        </div>

        <label
          className='flex items-start gap-2.5 p-3 rounded-2xl text-xs font-semibold cursor-pointer'
          style={{ background: 'rgba(245,158,11,0.1)', border: '1.5px solid #f59e0b' }}
        >
          <input
            type='checkbox'
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className='mt-0.5'
          />
          <span className='flex items-center gap-1.5'>
            <ShieldAlert size={15} className='shrink-0' />
            Tôi xác nhận muốn thực thi lệnh này song song trên {selectedHostIds.length} host đã chọn (hành động sẽ được
            ghi vào Nhật ký Audit).
          </span>
        </label>

        <div className='flex justify-end gap-2'>
          <button
            type='button'
            onClick={onClose}
            className='px-4 py-2 rounded-xl text-xs font-bold cursor-pointer'
            style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
          >
            Đóng
          </button>
          <button
            type='button'
            disabled={selectedHostIds.length === 0 || !confirmed || runMut.isPending}
            onClick={() => runMut.mutate()}
            className='flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50'
            style={{
              background: 'var(--cta)',
              border: '1.5px solid var(--text)',
              boxShadow: '2px 2px 0 var(--text)'
            }}
          >
            {runMut.isPending ? <Loader2 size={14} className='animate-spin' /> : <Play size={14} />}
            {runMut.isPending ? 'Đang chạy song song...' : 'Thực thi ngay'}
          </button>
        </div>

        {runResult && (
          <div className='space-y-3 pt-3 border-t' style={{ borderColor: 'var(--color-border)' }}>
            <p className='text-xs font-extrabold'>Kết quả theo từng host:</p>
            <div className='space-y-2.5'>
              {runResult.results.map((item) => (
                <div
                  key={item.hostId}
                  className='rounded-2xl p-3 space-y-1.5 text-xs'
                  style={{
                    background: 'var(--color-bg)',
                    border: `1.5px solid ${item.ok ? '#22c55e' : 'var(--color-down)'}`
                  }}
                >
                  <div className='flex items-center justify-between gap-2'>
                    <div className='flex items-center gap-1.5 font-bold'>
                      {item.ok ? (
                        <CheckCircle2 size={14} style={{ color: '#22c55e' }} />
                      ) : (
                        <XCircle size={14} style={{ color: 'var(--color-down)' }} />
                      )}
                      <span>{item.hostName}</span>
                      <span className='font-mono text-[11px]' style={{ color: 'var(--color-muted)' }}>
                        ({item.hostname})
                      </span>
                    </div>
                    <span className='font-mono text-[11px]' style={{ color: 'var(--color-muted)' }}>
                      exit={item.exitCode ?? 'null'}
                      {item.timedOut ? ' · TIMEOUT' : ''} · {item.durationMs}ms
                    </span>
                  </div>

                  {(item.stdout || item.stderr) && (
                    <pre
                      className='p-2.5 rounded-xl text-[11px] font-mono overflow-x-auto max-h-40 whitespace-pre-wrap'
                      style={{ background: '#0f172a', color: '#f8fafc' }}
                    >
                      {item.stdout}
                      {item.stderr ? `${item.stdout ? '\n' : ''}[stderr]\n${item.stderr}` : ''}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
