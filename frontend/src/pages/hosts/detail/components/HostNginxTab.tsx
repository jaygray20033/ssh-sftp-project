import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, FilePlus2, GlobeLock, Loader2, RefreshCw, RotateCcw, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { ApiError, hostToolsService } from '@lib/api'
import type { CertbotRunResult, NginxApplyResult, NginxLocation } from '@lib/types'
import { useAuthStore } from '@stores/authStore'

export function HostNginxTab({ hostId }: { hostId: string }) {
  const isViewer = useAuthStore((s) => s.user?.role === 'viewer')
  const qc = useQueryClient()

  const [selectedLocation, setSelectedLocation] = useState<NginxLocation>('conf.d')
  const [selectedName, setSelectedName] = useState<string>('')
  const [newFileName, setNewFileName] = useState<string>('')
  const [editorContent, setEditorContent] = useState<string>('')
  const [enableSite, setEnableSite] = useState<boolean>(true)
  const [applyOutcome, setApplyOutcome] = useState<NginxApplyResult | null>(null)

  // Certbot state
  const [domainsInput, setDomainsInput] = useState<string>('')
  const [certEmail, setCertEmail] = useState<string>('')
  const [certMode, setCertMode] = useState<'nginx' | 'webroot'>('nginx')
  const [certDryRun, setCertDryRun] = useState<boolean>(true)
  const [certResult, setCertResult] = useState<CertbotRunResult | null>(null)

  const overviewQuery = useQuery({
    queryKey: ['host', hostId, 'nginx-overview'],
    queryFn: () => hostToolsService.getNginxOverview(hostId)
  })

  const loadFileMut = useMutation({
    mutationFn: ({ location, name }: { location: NginxLocation; name: string }) =>
      hostToolsService.readNginxConfig(hostId, location, name),
    onSuccess: (res) => {
      setSelectedLocation(res.location)
      setSelectedName(res.name)
      setEditorContent(res.content)
      setApplyOutcome(null)
    },
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Không đọc được file cấu hình Nginx.')
    }
  })

  const applyMut = useMutation({
    mutationFn: () =>
      hostToolsService.applyNginxConfig(hostId, selectedLocation, selectedName, {
        content: editorContent,
        enableSite
      }),
    onSuccess: (res) => {
      setApplyOutcome(res)
      void qc.invalidateQueries({ queryKey: ['host', hostId, 'nginx-overview'] })
      if (res.applied) {
        toast.success('nginx -t hợp lệ — đã áp dụng và reload Nginx!')
      } else {
        toast.error('nginx -t báo lỗi — đã tự động khôi phục cấu hình cũ!')
      }
    },
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Áp dụng cấu hình Nginx thất bại.')
    }
  })

  const issueCertMut = useMutation({
    mutationFn: () => {
      const domains = domainsInput
        .split(/[\s,]+/)
        .map((d) => d.trim())
        .filter(Boolean)
      return hostToolsService.issueCertbot(hostId, {
        domains,
        email: certEmail.trim(),
        mode: certMode,
        dryRun: certDryRun
      })
    },
    onSuccess: (res) => {
      setCertResult(res)
      if (res.ok) toast.success(res.dryRun ? 'Kiểm tra cấp chứng chỉ (Dry-run) thành công!' : 'Đã cấp chứng chỉ SSL!')
      else toast.error('Certbot báo lỗi. Xem chi tiết bên dưới.')
    },
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Chạy Certbot thất bại.')
    }
  })

  const renewCertMut = useMutation({
    mutationFn: () => hostToolsService.renewCertbot(hostId, certDryRun),
    onSuccess: (res) => {
      setCertResult(res)
      if (res.ok) toast.success(res.dryRun ? 'Gia hạn thử (Dry-run) thành công!' : 'Đã gia hạn chứng chỉ SSL!')
      else toast.error('Gia hạn chứng chỉ gặp lỗi.')
    },
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Gia hạn chứng chỉ thất bại.')
    }
  })

  const startNewConfig = () => {
    const clean = newFileName.trim()
    if (!clean) return
    const finalName = clean.endsWith('.conf') ? clean : `${clean}.conf`
    setSelectedName(finalName)
    setEditorContent(
      `server {\n    listen 80;\n    server_name example.com;\n\n    location / {\n        proxy_pass http://127.0.0.1:3000;\n        proxy_set_header Host $host;\n        proxy_set_header X-Real-IP $remote_addr;\n    }\n}\n`
    )
    setNewFileName('')
    setApplyOutcome(null)
  }

  const overview = overviewQuery.data

  return (
    <div className='space-y-6'>
      {/* Overview Bar */}
      <div
        className='rounded-3xl p-5 flex flex-wrap items-center justify-between gap-3'
        style={{ background: 'var(--color-surface)', border: '2px solid var(--color-border)' }}
      >
        <div className='flex flex-wrap items-center gap-2 text-xs font-bold'>
          <span className='px-3 py-1.5 rounded-xl' style={{ background: 'var(--color-bg)' }}>
            Nginx: {overview?.installed ? (overview.active ? 'Đang chạy' : 'Đã cài (Đang dừng)') : 'Chưa cài'}
          </span>
          <span className='px-3 py-1.5 rounded-xl' style={{ background: 'var(--color-bg)' }}>
            Certbot: {overview?.certbotInstalled ? 'Đã cài' : 'Chưa cài'}
          </span>
        </div>

        <button
          type='button'
          onClick={() => void overviewQuery.refetch()}
          className='flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer'
          style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
        >
          <RefreshCw size={13} /> Làm mới
        </button>
      </div>

      {/* Config List & Editor */}
      <div className='grid grid-cols-1 lg:grid-cols-3 gap-4'>
        <div
          className='rounded-3xl p-5 space-y-3'
          style={{ background: 'var(--color-surface)', border: '2px solid var(--color-border)' }}
        >
          <h3 className='text-sm font-extrabold'>Danh sách file cấu hình</h3>

          {overviewQuery.isLoading ? (
            <div className='py-6 flex items-center gap-2 text-xs'>
              <Loader2 size={14} className='animate-spin' /> Đang đọc /etc/nginx...
            </div>
          ) : (overview?.sites.length ?? 0) === 0 ? (
            <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
              Chưa có file cấu hình nào trong <code>conf.d</code> hoặc <code>sites-available</code>.
            </p>
          ) : (
            <div className='space-y-1.5 max-h-72 overflow-y-auto'>
              {overview!.sites.map((site) => {
                const active = selectedLocation === site.location && selectedName === site.name
                return (
                  <button
                    key={`${site.location}/${site.name}`}
                    type='button'
                    onClick={() => loadFileMut.mutate({ location: site.location, name: site.name })}
                    className='w-full text-left px-3 py-2 rounded-xl text-xs font-mono font-bold cursor-pointer'
                    style={{
                      background: active ? 'var(--cta)' : 'var(--color-bg)',
                      color: active ? '#fff' : 'var(--color-text)',
                      border: '1.5px solid var(--color-border)'
                    }}
                  >
                    {site.location}/{site.name}
                    {!site.enabled && ' (disabled)'}
                  </button>
                )
              })}
            </div>
          )}

          {!isViewer && (
            <div className='pt-2 border-t space-y-2' style={{ borderColor: 'var(--color-border)' }}>
              <label className='block text-xs font-bold'>Tạo file cấu hình mới</label>
              <select
                value={selectedLocation}
                onChange={(e) => setSelectedLocation(e.target.value as NginxLocation)}
                className='w-full px-2.5 py-1.5 rounded-xl text-xs font-semibold'
                style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
              >
                <option value='conf.d'>/etc/nginx/conf.d</option>
                <option value='sites-available'>/etc/nginx/sites-available</option>
              </select>
              <div className='flex gap-1.5'>
                <input
                  type='text'
                  value={newFileName}
                  onChange={(e) => setNewFileName(e.target.value)}
                  placeholder='app.conf'
                  className='flex-1 px-2.5 py-1.5 rounded-xl text-xs font-mono'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                />
                <button
                  type='button'
                  onClick={startNewConfig}
                  className='px-3 py-1.5 rounded-xl text-xs font-bold text-white cursor-pointer'
                  style={{ background: 'var(--primary)' }}
                >
                  <FilePlus2 size={14} />
                </button>
              </div>
            </div>
          )}
        </div>

        <div
          className='lg:col-span-2 rounded-3xl p-5 space-y-3'
          style={{ background: 'var(--color-surface)', border: '2px solid var(--color-border)' }}
        >
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <h3 className='text-sm font-extrabold font-mono'>
              {selectedName ? `/etc/nginx/${selectedLocation}/${selectedName}` : 'Chọn một file bên trái để xem/sửa'}
            </h3>

            {selectedName && !isViewer && (
              <div className='flex items-center gap-3'>
                {selectedLocation === 'sites-available' && (
                  <label className='flex items-center gap-1.5 text-xs font-semibold cursor-pointer'>
                    <input type='checkbox' checked={enableSite} onChange={(e) => setEnableSite(e.target.checked)} />
                    Symlink sites-enabled
                  </label>
                )}

                <button
                  type='button'
                  disabled={applyMut.isPending || !editorContent.trim()}
                  onClick={() => applyMut.mutate()}
                  className='flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50'
                  style={{
                    background: 'var(--cta)',
                    border: '1.5px solid var(--text)',
                    boxShadow: '2px 2px 0 var(--text)'
                  }}
                >
                  {applyMut.isPending ? <Loader2 size={14} className='animate-spin' /> : <ShieldCheck size={14} />}
                  Kiểm tra nginx -t & Áp dụng
                </button>
              </div>
            )}
          </div>

          <textarea
            rows={14}
            readOnly={!selectedName || isViewer}
            value={editorContent}
            onChange={(e) => setEditorContent(e.target.value)}
            spellCheck={false}
            placeholder='Nội dung file cấu hình Nginx sẽ hiển thị tại đây...'
            className='w-full p-3.5 rounded-2xl text-xs font-mono'
            style={{ background: '#0f172a', color: '#f8fafc', border: '2px solid var(--text)' }}
          />

          {applyOutcome && (
            <div
              className='rounded-2xl p-3 text-xs space-y-1.5'
              style={{
                background: applyOutcome.applied ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)',
                border: `1.5px solid ${applyOutcome.applied ? '#22c55e' : 'var(--color-down)'}`
              }}
            >
              <p className='font-extrabold flex items-center gap-1.5'>
                {applyOutcome.applied ? (
                  <>
                    <CheckCircle2 size={15} /> Cấu hình hợp lệ — Đã reload Nginx
                  </>
                ) : (
                  <>
                    <RotateCcw size={15} /> nginx -t lỗi — Đã tự động khôi phục bản cấu hình trước đó!
                  </>
                )}
              </p>
              <pre className='font-mono text-[11px] whitespace-pre-wrap'>{applyOutcome.testOutput}</pre>
            </div>
          )}
        </div>
      </div>

      {/* Let's Encrypt Certbot Card */}
      {!isViewer && (
        <div
          className='rounded-3xl p-5 space-y-4'
          style={{ background: 'var(--color-surface)', border: '2px solid var(--color-border)' }}
        >
          <div className='flex items-center gap-2'>
            <GlobeLock size={18} />
            <h3 className='text-base font-extrabold'>Chứng chỉ HTTPS Let&apos;s Encrypt (Certbot)</h3>
          </div>

          <div className='grid grid-cols-1 sm:grid-cols-3 gap-3'>
            <div>
              <label className='block text-xs font-bold mb-1'>Tên miền (cách nhau bằng dấu phẩy)</label>
              <input
                type='text'
                value={domainsInput}
                onChange={(e) => setDomainsInput(e.target.value)}
                placeholder='example.com, www.example.com'
                className='w-full px-3 py-2 rounded-xl text-xs font-mono'
                style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
              />
            </div>

            <div>
              <label className='block text-xs font-bold mb-1'>Email nhận cảnh báo hết hạn</label>
              <input
                type='email'
                value={certEmail}
                onChange={(e) => setCertEmail(e.target.value)}
                placeholder='admin@example.com'
                className='w-full px-3 py-2 rounded-xl text-xs font-mono'
                style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
              />
            </div>

            <div>
              <label className='block text-xs font-bold mb-1'>Chế độ xác thực</label>
              <select
                value={certMode}
                onChange={(e) => setCertMode(e.target.value as 'nginx' | 'webroot')}
                className='w-full px-3 py-2 rounded-xl text-xs font-semibold'
                style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
              >
                <option value='nginx'>Plugin --nginx (Tự động sửa HTTPS)</option>
                <option value='webroot'>Webroot (/var/www/certbot)</option>
              </select>
            </div>
          </div>

          <div className='flex flex-wrap items-center justify-between gap-3'>
            <label className='flex items-center gap-2 text-xs font-bold cursor-pointer'>
              <input type='checkbox' checked={certDryRun} onChange={(e) => setCertDryRun(e.target.checked)} />
              Chế độ chạy thử (<code>--dry-run</code> qua staging Let&apos;s Encrypt, tránh bị giới hạn rate limit)
            </label>

            <div className='flex flex-wrap items-center gap-2'>
              <button
                type='button'
                disabled={renewCertMut.isPending || issueCertMut.isPending}
                onClick={() => renewCertMut.mutate()}
                className='px-4 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50'
                style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
              >
                {renewCertMut.isPending ? 'Đang gia hạn...' : 'Gia hạn tất cả chứng chỉ (Renew)'}
              </button>

              <button
                type='button'
                disabled={!domainsInput.trim() || !certEmail.trim() || issueCertMut.isPending || renewCertMut.isPending}
                onClick={() => issueCertMut.mutate()}
                className='px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50'
                style={{
                  background: 'var(--cta)',
                  border: '1.5px solid var(--text)',
                  boxShadow: '2px 2px 0 var(--text)'
                }}
              >
                {issueCertMut.isPending ? 'Đang yêu cầu chứng chỉ...' : 'Cấp chứng chỉ mới'}
              </button>
            </div>
          </div>

          {certResult && (
            <pre
              className='p-3 rounded-2xl text-[11px] font-mono overflow-x-auto max-h-48 whitespace-pre-wrap'
              style={{ background: '#0f172a', color: '#f8fafc' }}
            >
              {certResult.output || `Exit code: ${String(certResult.exitCode)}`}
            </pre>
          )}
        </div>
      )}
    </div>
  )
}
