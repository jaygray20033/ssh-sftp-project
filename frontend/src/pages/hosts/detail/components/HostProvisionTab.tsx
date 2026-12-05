import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Eye, Loader2, Play, RefreshCw, ServerCog, ShieldAlert, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { ApiError, hostToolsService } from '@lib/api'
import type { ProvisionRunResponse } from '@lib/types'
import { useAuthStore } from '@stores/authStore'

export function HostProvisionTab({ hostId }: { hostId: string }) {
  const isViewer = useAuthStore((s) => s.user?.role === 'viewer')
  const qc = useQueryClient()

  const [installBaseTools, setInstallBaseTools] = useState(true)
  const [installDocker, setInstallDocker] = useState(true)
  const [installNginx, setInstallNginx] = useState(true)
  const [configureFirewall, setConfigureFirewall] = useState(true)
  const [confirmed, setConfirmed] = useState(false)
  const [lastRun, setLastRun] = useState<ProvisionRunResponse | null>(null)

  const preflightQuery = useQuery({
    queryKey: ['host', hostId, 'provision-preflight'],
    queryFn: () => hostToolsService.getProvisionPreflight(hostId)
  })

  const runMut = useMutation({
    mutationFn: (dryRun: boolean) =>
      hostToolsService.runProvision(hostId, {
        installBaseTools,
        installDocker,
        installNginx,
        configureFirewall,
        dryRun,
        confirmed: dryRun ? false : confirmed
      }),
    onSuccess: (res) => {
      setLastRun(res)
      if (!res.dryRun) {
        void qc.invalidateQueries({ queryKey: ['host', hostId, 'provision-preflight'] })
        if (res.ok) toast.success('Đã hoàn tất khởi tạo server!')
        else toast.error('Quá trình khởi tạo dừng lại do có bước lỗi.')
      } else {
        toast.success('Đã tạo kế hoạch Dry-run (không thay đổi hệ thống).')
      }
    },
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Thực thi khởi tạo thất bại.')
    }
  })

  const preflight = preflightQuery.data

  return (
    <div className='space-y-6'>
      {/* Pre-flight Check Card */}
      <div
        className='rounded-3xl p-5 space-y-4'
        style={{ background: 'var(--color-surface)', border: '2px solid var(--color-border)' }}
      >
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div className='flex items-center gap-2'>
            <ServerCog size={18} />
            <h3 className='text-base font-extrabold'>Kiểm tra trước khi khởi tạo (Pre-flight Check)</h3>
          </div>

          <button
            type='button'
            onClick={() => void preflightQuery.refetch()}
            className='flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer'
            style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
          >
            <RefreshCw size={13} /> Kiểm tra lại
          </button>
        </div>

        {preflightQuery.isLoading ? (
          <div className='py-6 flex items-center gap-2 text-xs'>
            <Loader2 size={14} className='animate-spin' /> Đang kiểm tra hệ điều hành, quyền sudo và dung lượng đĩa...
          </div>
        ) : preflight ? (
          <div className='space-y-3 text-xs'>
            <div className='grid grid-cols-2 sm:grid-cols-4 gap-2.5'>
              <div className='p-3 rounded-2xl' style={{ background: 'var(--color-bg)' }}>
                <p style={{ color: 'var(--color-muted)' }}>Hệ điều hành</p>
                <p className='font-extrabold mt-0.5'>
                  {preflight.osPrettyName} ({preflight.packageFamily})
                </p>
              </div>
              <div className='p-3 rounded-2xl' style={{ background: 'var(--color-bg)' }}>
                <p style={{ color: 'var(--color-muted)' }}>Quyền quản trị</p>
                <p
                  className='font-extrabold mt-0.5'
                  style={{ color: preflight.hasRootOrSudo ? '#22c55e' : 'var(--color-down)' }}
                >
                  {preflight.hasRootOrSudo ? 'Có root / sudo -n' : 'Thiếu root / sudo'}
                </p>
              </div>
              <div className='p-3 rounded-2xl' style={{ background: 'var(--color-bg)' }}>
                <p style={{ color: 'var(--color-muted)' }}>Ổ đĩa trống (/)</p>
                <p className='font-extrabold mt-0.5'>{preflight.diskFreeMb} MB</p>
              </div>
              <div className='p-3 rounded-2xl' style={{ background: 'var(--color-bg)' }}>
                <p style={{ color: 'var(--color-muted)' }}>Cổng SSH bảo vệ</p>
                <p className='font-extrabold font-mono mt-0.5'>TCP {preflight.sshPort}</p>
              </div>
            </div>

            <div className='flex flex-wrap gap-2'>
              {(
                [
                  { label: 'Docker', ok: preflight.installed.docker },
                  { label: 'Docker Compose', ok: preflight.installed.dockerCompose },
                  { label: 'Nginx', ok: preflight.installed.nginx },
                  { label: 'Certbot', ok: preflight.installed.certbot },
                  { label: 'UFW Firewall', ok: preflight.installed.ufw }
                ] as const
              ).map((item) => (
                <span
                  key={item.label}
                  className='px-3 py-1 rounded-xl font-bold'
                  style={{
                    background: item.ok ? 'rgba(34,197,94,0.12)' : 'var(--color-bg)',
                    border: '1px solid var(--color-border)'
                  }}
                >
                  {item.label}: {item.ok ? 'Đã cài' : 'Chưa cài'}
                </span>
              ))}
            </div>

            {preflight.warnings.length > 0 && (
              <div
                className='rounded-2xl p-3 space-y-1'
                style={{ background: 'rgba(245,158,11,0.12)', border: '1.5px solid #f59e0b' }}
              >
                {preflight.warnings.map((w, idx) => (
                  <p key={idx} className='font-semibold flex items-center gap-1.5'>
                    <ShieldAlert size={14} className='shrink-0' /> {w}
                  </p>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </div>

      {/* Provisioning Runner Card */}
      {!isViewer && (
        <div
          className='rounded-3xl p-5 space-y-4'
          style={{ background: 'var(--color-surface)', border: '2px solid var(--color-border)' }}
        >
          <h3 className='text-base font-extrabold'>Chọn thành phần cần khởi tạo</h3>

          <div className='grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs font-bold'>
            <label
              className='flex items-center gap-2 p-3 rounded-2xl cursor-pointer'
              style={{ background: 'var(--color-bg)' }}
            >
              <input
                type='checkbox'
                checked={installBaseTools}
                onChange={(e) => setInstallBaseTools(e.target.checked)}
              />
              Công cụ cơ bản (curl, git, ca-certificates)
            </label>
            <label
              className='flex items-center gap-2 p-3 rounded-2xl cursor-pointer'
              style={{ background: 'var(--color-bg)' }}
            >
              <input type='checkbox' checked={installDocker} onChange={(e) => setInstallDocker(e.target.checked)} />
              Docker Engine + Docker Compose (tự bỏ qua nếu đã có)
            </label>
            <label
              className='flex items-center gap-2 p-3 rounded-2xl cursor-pointer'
              style={{ background: 'var(--color-bg)' }}
            >
              <input type='checkbox' checked={installNginx} onChange={(e) => setInstallNginx(e.target.checked)} />
              Nginx + Certbot Let&apos;s Encrypt
            </label>
            <label
              className='flex items-center gap-2 p-3 rounded-2xl cursor-pointer'
              style={{ background: 'var(--color-bg)' }}
            >
              <input
                type='checkbox'
                checked={configureFirewall}
                onChange={(e) => setConfigureFirewall(e.target.checked)}
              />
              Tường lửa UFW cơ bản (luôn mở trước cổng SSH hiện tại + 80/443)
            </label>
          </div>

          <label className='flex items-center gap-2 text-xs font-semibold cursor-pointer'>
            <input type='checkbox' checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
            Tôi đã kiểm tra kế hoạch và xác nhận thực thi cài đặt thật lên máy chủ này.
          </label>

          <div className='flex flex-wrap justify-end gap-2'>
            <button
              type='button'
              disabled={runMut.isPending}
              onClick={() => runMut.mutate(true)}
              className='flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50'
              style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
            >
              <Eye size={14} />
              Chạy thử Dry-run (chỉ xem lệnh)
            </button>

            <button
              type='button'
              disabled={runMut.isPending || !confirmed || preflight?.ready === false}
              onClick={() => runMut.mutate(false)}
              className='flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50'
              style={{
                background: 'var(--cta)',
                border: '1.5px solid var(--text)',
                boxShadow: '2px 2px 0 var(--text)'
              }}
            >
              {runMut.isPending ? <Loader2 size={14} className='animate-spin' /> : <Play size={14} />}
              Thực thi khởi tạo Server
            </button>
          </div>

          {lastRun && (
            <div className='space-y-3 pt-3 border-t' style={{ borderColor: 'var(--color-border)' }}>
              <p className='text-xs font-extrabold'>
                {lastRun.dryRun ? 'Kế hoạch Dry-run từng bước:' : 'Kết quả thực thi từng bước:'}
              </p>

              {lastRun.steps.map((step, idx) => (
                <div
                  key={step.id}
                  className='rounded-2xl p-3.5 space-y-2 text-xs'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                >
                  <div className='flex items-center justify-between gap-2 font-bold'>
                    <div className='flex items-center gap-1.5'>
                      {step.status === 'failed' ? (
                        <XCircle size={15} style={{ color: 'var(--color-down)' }} />
                      ) : (
                        <CheckCircle2 size={15} style={{ color: '#22c55e' }} />
                      )}
                      <span>
                        Bước {idx + 1}: {step.title}
                      </span>
                    </div>
                    <span className='font-mono text-[11px]' style={{ color: 'var(--color-muted)' }}>
                      {step.status.toUpperCase()}
                      {step.durationMs > 0 ? ` · ${step.durationMs}ms` : ''}
                    </span>
                  </div>

                  <pre
                    className='p-3 rounded-xl text-[11px] font-mono overflow-x-auto max-h-48 whitespace-pre-wrap'
                    style={{ background: '#0f172a', color: '#f8fafc' }}
                  >
                    {step.output}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
