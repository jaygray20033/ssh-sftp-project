import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, FolderUp, GitBranch, Loader2, Play, Plus, Trash2, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { ApiError, hostsService, workflowsService } from '@lib/api'
import { formatFromNow } from '@lib/format'
import type { WorkflowRunStatus } from '@lib/types'
import { useAuthStore } from '@stores/authStore'
import { WorkflowCreateModal } from './components/WorkflowCreateModal'

const STATUS_BADGES: Record<WorkflowRunStatus, { label: string; color: string; bg: string }> = {
  idle: { label: 'Chưa chạy', color: 'var(--color-muted)', bg: 'var(--color-bg)' },
  running: { label: 'Đang chạy...', color: '#3b82f6', bg: 'rgba(59,130,246,0.12)' },
  success: { label: 'Thành công', color: '#22c55e', bg: 'rgba(34,197,94,0.12)' },
  failed: { label: 'Gặp sự cố', color: 'var(--color-down)', bg: 'rgba(239,68,68,0.12)' }
}

export default function WorkflowsPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const isViewer = useAuthStore((s) => s.user?.role === 'viewer')
  const [creating, setCreating] = useState(false)

  const workflowsQuery = useQuery({
    queryKey: ['workflows'],
    queryFn: () => workflowsService.listWorkflows(),
    refetchInterval: 8_000
  })

  const hostsQuery = useQuery({
    queryKey: ['hosts', 'for-workflows'],
    queryFn: () => hostsService.getHosts({ limit: 100, offset: 0 })
  })

  const runMut = useMutation({
    mutationFn: (id: string) => workflowsService.triggerRun(id),
    onSuccess: (run, id) => {
      toast.success('Đã kích hoạt chạy lại Workflow!')
      navigate(`/workflows/${id}?run=${run.id}`)
    },
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Không thể kích hoạt Workflow.')
    }
  })

  const deleteMut = useMutation({
    mutationFn: (id: string) => workflowsService.deleteWorkflow(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['workflows'] })
      toast.success('Đã xoá Workflow.')
    },
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Xoá Workflow thất bại.')
    }
  })

  const workflows = workflowsQuery.data ?? []
  const hosts = hostsQuery.data?.entries ?? []

  return (
    <div className='space-y-6'>
      <div className='flex flex-col sm:flex-row sm:items-center justify-between gap-4'>
        <div className='flex items-center gap-3'>
          <div
            className='w-11 h-11 rounded-2xl flex items-center justify-center text-white shrink-0'
            style={{
              background: 'var(--cta)',
              border: '2px solid var(--text)',
              boxShadow: '3px 3px 0 var(--text)'
            }}
          >
            <Zap size={20} />
          </div>
          <div>
            <h1 className='text-2xl font-extrabold tracking-tight'>Workflow Tự động hoá (A → Z)</h1>
            <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
              Đẩy code hoặc nối GitHub → Tự nhận diện Stack → Sinh CI/CD → Build/Deploy Prod → Nginx/SSL → Giám sát &
              Cảnh báo
            </p>
          </div>
        </div>

        {!isViewer && (
          <button
            type='button'
            onClick={() => setCreating(true)}
            className='flex items-center gap-2 px-5 py-2.5 rounded-2xl text-xs font-extrabold text-white cursor-pointer self-start'
            style={{
              background: 'var(--cta)',
              border: '2px solid var(--text)',
              boxShadow: '3px 3px 0 var(--text)'
            }}
          >
            <Plus size={16} /> Tạo Workflow A→Z mới
          </button>
        )}
      </div>

      {workflowsQuery.isLoading ? (
        <div className='py-20 flex items-center justify-center gap-2 text-sm'>
          <Loader2 size={16} className='animate-spin' /> Đang tải danh sách Workflow...
        </div>
      ) : workflows.length === 0 ? (
        <div
          className='rounded-3xl p-10 text-center space-y-3'
          style={{
            background: 'var(--color-surface)',
            border: '2px dashed var(--color-border)'
          }}
        >
          <p className='text-base font-extrabold'>Chưa có Workflow tự động hoá nào</p>
          <p className='text-xs max-w-lg mx-auto' style={{ color: 'var(--color-muted)' }}>
            Thay vì thao tác lẻ trên nhiều trang, bạn chỉ cần tạo một Workflow duy nhất để hệ thống tự động nhận code,
            phát hiện ngôn ngữ, sinh CI/CD, build/deploy lên VPS và gắn theo dõi Website + Cảnh báo CPU/RAM/Disk.
          </p>
          {!isViewer && (
            <button
              type='button'
              onClick={() => setCreating(true)}
              className='inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl text-xs font-extrabold text-white cursor-pointer'
              style={{
                background: 'var(--cta)',
                border: '2px solid var(--text)',
                boxShadow: '2px 2px 0 var(--text)'
              }}
            >
              <Zap size={15} /> Bắt đầu tạo Workflow đầu tiên
            </button>
          )}
        </div>
      ) : (
        <div className='grid grid-cols-1 lg:grid-cols-2 gap-4'>
          {workflows.map((wf) => {
            const badge = STATUS_BADGES[wf.lastRunStatus] ?? STATUS_BADGES.idle
            const hostName = hosts.find((h) => h.id === wf.hostId)?.name ?? 'Host'

            return (
              <div
                key={wf.id}
                className='rounded-3xl p-5 flex flex-col justify-between gap-4'
                style={{
                  background: 'var(--color-surface)',
                  border: '2px solid var(--color-border)',
                  boxShadow: 'var(--clay-shadow-md)'
                }}
              >
                <div className='space-y-2'>
                  <div className='flex items-center justify-between gap-2 flex-wrap'>
                    <h2 className='text-lg font-extrabold truncate'>{wf.name}</h2>
                    <span
                      className='px-2.5 py-1 rounded-xl text-xs font-bold'
                      style={{ background: badge.bg, color: badge.color }}
                    >
                      {badge.label}
                    </span>
                  </div>

                  <p
                    className='text-xs font-mono truncate flex items-center gap-1.5'
                    style={{ color: 'var(--color-muted)' }}
                  >
                    {wf.sourceType === 'git' ? (
                      <>
                        <GitBranch size={13} /> {wf.repoUrl} ({wf.branch})
                      </>
                    ) : (
                      <>
                        <FolderUp size={13} /> Nguồn đẩy lên từ máy tính (.ZIP / Folder)
                      </>
                    )}
                  </p>

                  <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
                    Máy chủ: <b>{hostName}</b> → <code>{wf.deployPath}</code>
                    {wf.frontendDeployPath && (
                      <>
                        {' '}
                        · FE tĩnh: <code>{wf.frontendDeployPath}/current</code>
                      </>
                    )}
                    {wf.domain && ` · Domain: ${wf.domain}`}
                  </p>

                  <div className='flex flex-wrap gap-1.5 pt-1 text-[11px] font-bold'>
                    {wf.enableCicdGenerator && (
                      <span className='px-2 py-0.5 rounded-lg' style={{ background: 'var(--color-bg)' }}>
                        Sinh CI/CD
                      </span>
                    )}
                    {wf.enableDeploy && (
                      <span className='px-2 py-0.5 rounded-lg' style={{ background: 'var(--color-bg)' }}>
                        Auto Deploy
                      </span>
                    )}
                    {wf.enableNginxProxy && (
                      <span className='px-2 py-0.5 rounded-lg' style={{ background: 'var(--color-bg)' }}>
                        Nginx {wf.enableSslCertbot ? '+ SSL' : ''}
                      </span>
                    )}
                    {wf.enableMonitoring && (
                      <span className='px-2 py-0.5 rounded-lg' style={{ background: 'var(--color-bg)' }}>
                        Monitoring + Alerts
                      </span>
                    )}
                  </div>
                </div>

                <div
                  className='flex items-center justify-between gap-2 pt-3 border-t'
                  style={{ borderColor: 'var(--color-border)' }}
                >
                  <span className='text-xs' style={{ color: 'var(--color-muted)' }}>
                    {wf.lastRunAt ? `Chạy gần nhất: ${formatFromNow(wf.lastRunAt)}` : 'Chưa chạy lần nào'}
                  </span>

                  <div className='flex items-center gap-2'>
                    {!isViewer && (wf.sourceType === 'git' || wf.hasUploadedArchive) && (
                      <button
                        type='button'
                        disabled={wf.lastRunStatus === 'running' || runMut.isPending}
                        onClick={() => runMut.mutate(wf.id)}
                        className='flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50'
                        style={{ background: 'var(--primary)', border: '1.5px solid var(--text)' }}
                      >
                        <Play size={12} /> Chạy lại
                      </button>
                    )}

                    <button
                      type='button'
                      onClick={() => navigate(`/workflows/${wf.id}`)}
                      className='flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer'
                      style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                    >
                      Chi tiết <ArrowRight size={13} />
                    </button>

                    {!isViewer && (
                      <button
                        type='button'
                        disabled={wf.lastRunStatus === 'running'}
                        onClick={() => window.confirm(`Xoá Workflow "${wf.name}"?`) && deleteMut.mutate(wf.id)}
                        className='p-1.5 rounded-xl cursor-pointer disabled:opacity-40'
                        style={{ color: 'var(--color-down)' }}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {creating && (
        <WorkflowCreateModal
          hosts={hosts}
          onClose={() => setCreating(false)}
          onCreated={(wfId, runId) => {
            setCreating(false)
            void qc.invalidateQueries({ queryKey: ['workflows'] })
            navigate(runId ? `/workflows/${wfId}?run=${runId}` : `/workflows/${wfId}`)
          }}
        />
      )}
    </div>
  )
}
