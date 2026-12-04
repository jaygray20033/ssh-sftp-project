import { useEffect, useRef, useState } from 'react'
import { Loader2, Pause, Play, Square, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { logsService } from '@lib/services/logs.service'
import { logStreamSocketUrl } from '@lib/terminal-url'
import type { LogSourceType, LogStreamServerMessage } from '@lib/types'

const MAX_BUFFER_LINES = 1000

const FILE_PRESETS = ['/var/log/nginx/access.log', '/var/log/nginx/error.log', '/var/log/syslog', '/var/log/auth.log']

const UNIT_PRESETS = ['nginx', 'sshd', 'docker', 'pm2-root']

export function HostLogsTab({ hostId }: { hostId: string }) {
  const [source, setSource] = useState<LogSourceType>('file')
  const [target, setTarget] = useState('/var/log/nginx/access.log')
  const [tailLines, setTailLines] = useState(100)
  const [status, setStatus] = useState<'idle' | 'connecting' | 'streaming' | 'closed' | 'error'>('idle')
  const [statusReason, setStatusReason] = useState<string>('')
  const [paused, setPaused] = useState(false)
  const [lines, setLines] = useState<string[]>([])

  const wsRef = useRef<WebSocket | null>(null)
  const boxRef = useRef<HTMLDivElement | null>(null)
  const pausedRef = useRef(false)
  pausedRef.current = paused

  const stopStream = () => {
    if (wsRef.current) {
      wsRef.current.close()
      wsRef.current = null
    }
    setStatus('closed')
  }

  useEffect(() => {
    return () => {
      wsRef.current?.close()
      wsRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!paused && boxRef.current) {
      boxRef.current.scrollTop = boxRef.current.scrollHeight
    }
  }, [lines, paused])

  const startStream = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!target.trim()) return

    wsRef.current?.close()
    setStatus('connecting')
    setStatusReason('')

    try {
      const { ticket } = await logsService.createLogTicket({
        hostId,
        source,
        target: target.trim(),
        lines: tailLines
      })

      const ws = new WebSocket(logStreamSocketUrl(ticket))
      wsRef.current = ws

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as LogStreamServerMessage
          if (msg.type === 'ready') {
            setStatus('streaming')
            setStatusReason(`${msg.source === 'journal' ? 'journalctl -u' : 'tail -f'} ${msg.target}`)
          } else if (msg.type === 'line') {
            setLines((prev) => {
              const next = [...prev, msg.data]
              return next.length > MAX_BUFFER_LINES ? next.slice(next.length - MAX_BUFFER_LINES) : next
            })
          } else if (msg.type === 'throttled') {
            setLines((prev) => [...prev, `[ShellDeck] Đã lược bớt ${msg.dropped} dòng/giây do tốc độ quá nhanh`])
          } else if (msg.type === 'error') {
            setStatus('error')
            setStatusReason(msg.message)
            toast.error(msg.message)
          } else if (msg.type === 'closed') {
            setStatus((cur) => (cur === 'error' ? 'error' : 'closed'))
            setStatusReason(msg.reason)
          }
        } catch {
          // ignore malformed frames
        }
      }

      ws.onerror = () => {
        setStatus('error')
        setStatusReason('Kết nối WebSocket bị ngắt')
      }

      ws.onclose = () => {
        setStatus((cur) => (cur === 'streaming' || cur === 'connecting' ? 'closed' : cur))
      }
    } catch (err) {
      setStatus('error')
      const message = err instanceof Error ? err.message : 'Không thể mở luồng xem log'
      setStatusReason(message)
      toast.error(message)
    }
  }

  return (
    <div className='space-y-4'>
      <form
        onSubmit={(e) => void startStream(e)}
        className='rounded-3xl p-5 space-y-4'
        style={{
          background: 'var(--color-surface)',
          border: '2px solid var(--color-border)',
          boxShadow: 'var(--clay-shadow-sm)'
        }}
      >
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div className='flex gap-1.5'>
            <button
              type='button'
              onClick={() => {
                setSource('file')
                setTarget('/var/log/nginx/access.log')
              }}
              className='px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer'
              style={{
                background: source === 'file' ? 'var(--color-primary)' : 'var(--color-bg)',
                color: source === 'file' ? '#fff' : 'var(--color-text)',
                border: '1.5px solid var(--color-border)'
              }}
            >
              File log (tail -f)
            </button>
            <button
              type='button'
              onClick={() => {
                setSource('journal')
                setTarget('nginx')
              }}
              className='px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer'
              style={{
                background: source === 'journal' ? 'var(--color-primary)' : 'var(--color-bg)',
                color: source === 'journal' ? '#fff' : 'var(--color-text)',
                border: '1.5px solid var(--color-border)'
              }}
            >
              Systemd (journalctl -u)
            </button>
          </div>

          <div className='flex items-center gap-1.5 flex-wrap'>
            {(source === 'file' ? FILE_PRESETS : UNIT_PRESETS).map((preset) => (
              <button
                key={preset}
                type='button'
                onClick={() => setTarget(preset)}
                className='px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold cursor-pointer'
                style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className='flex flex-wrap gap-2'>
          <input
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder={source === 'file' ? '/var/log/nginx/access.log' : 'nginx.service'}
            className='flex-1 min-w-56 px-3 py-2 rounded-xl text-sm font-mono'
            style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
          />
          <select
            value={tailLines}
            onChange={(e) => setTailLines(Number(e.target.value))}
            className='px-3 py-2 rounded-xl text-xs font-bold'
            style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
          >
            <option value={50}>50 dòng đầu</option>
            <option value={100}>100 dòng đầu</option>
            <option value={250}>250 dòng đầu</option>
          </select>

          {status === 'streaming' || status === 'connecting' ? (
            <button
              type='button'
              onClick={stopStream}
              className='flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer'
              style={{ background: 'var(--color-down)', border: '1.5px solid var(--text)' }}
            >
              <Square size={13} />
              Dừng
            </button>
          ) : (
            <button
              type='submit'
              className='flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer'
              style={{ background: 'var(--cta)', border: '1.5px solid var(--text)' }}
            >
              <Play size={13} />
              Xem trực tiếp
            </button>
          )}
        </div>

        <div className='flex items-center justify-between text-xs flex-wrap gap-2'>
          <span style={{ color: status === 'error' ? 'var(--color-down)' : 'var(--color-muted)' }}>
            {status === 'connecting' && (
              <span className='inline-flex items-center gap-1'>
                <Loader2 size={12} className='animate-spin' /> Đang xin ticket & mở luồng...
              </span>
            )}
            {status === 'streaming' && `🟢 Đang phát trực tiếp: ${statusReason}`}
            {status === 'closed' && `⚪ Đã dừng${statusReason ? `: ${statusReason}` : ''}`}
            {status === 'error' && `🔴 Lỗi: ${statusReason}`}
            {status === 'idle' && 'Chỉ cho phép đường dẫn trong whitelist (/var/log, /var/www) hoặc tên unit hợp lệ.'}
          </span>

          <div className='flex items-center gap-2'>
            <button
              type='button'
              onClick={() => setPaused((p) => !p)}
              className='flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold cursor-pointer'
              style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
            >
              <Pause size={12} />
              {paused ? 'Tiếp tục cuộn' : 'Tạm dừng cuộn'}
            </button>
            <button
              type='button'
              onClick={() => setLines([])}
              className='flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold cursor-pointer'
              style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
            >
              <Trash2 size={12} />
              Xoá khung
            </button>
          </div>
        </div>
      </form>

      <div
        ref={boxRef}
        className='rounded-3xl p-4 font-mono text-xs overflow-auto h-112 leading-relaxed'
        style={{
          background: '#0f172a',
          color: '#e2e8f0',
          border: '2px solid var(--text)',
          boxShadow: 'var(--clay-shadow-md)'
        }}
      >
        {lines.length === 0 ? (
          <p className='text-slate-400'>Chưa có dữ liệu log. Chọn nguồn và bấm "Xem trực tiếp".</p>
        ) : (
          lines.map((line, idx) => (
            <div key={idx} className='whitespace-pre-wrap break-all hover:bg-slate-800/60 px-1 rounded'>
              {line}
            </div>
          ))
        )}
      </div>
    </div>
  )
}
