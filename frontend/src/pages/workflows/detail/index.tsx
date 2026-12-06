import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import JSZip from 'jszip'
import {
  ArrowLeft,
  Bell,
  CheckCircle2,
  Circle,
  ExternalLink,
  FolderArchive,
  FolderUp,
  Globe,
  Loader2,
  MinusCircle,
  Play,
  Rocket,
  Upload,
  XCircle,
  Zap
} from 'lucide-react'
import { toast } from 'sonner'
import { ApiError, workflowsService } from '@lib/api'
import { formatFromNow } from '@lib/format'
import type { WorkflowStageStatus } from '@lib/types'
import { DeployLivePanel } from '@pages/projects/components/DeployLivePanel'
import { useAuthStore } from '@stores/authStore'
import { packFolderFilesToZip } from '../zip-folder'

function StageIcon({ status }: { status: WorkflowStageStatus }) {
  if (status === 'running') return <Loader2 size={17} className='animate-spin shrink-0' style={{ color: '#3b82f6' }} />
  if (status === 'success') return <CheckCircle2 size={17} className='shrink-0' style={{ color: '#22c55e' }} />
  if (status === 'failed') return <XCircle size={17} className='shrink-0' style={{ color: 'var(--color-down)' }} />
  if (status === 'skipped')
    return <MinusCircle size={17} className='shrink-0' style={{ color: 'var(--color-muted)' }} />
  return <Circle size={17} className='shrink-0' style={{ color: 'var(--color-muted)' }} />
}

export default function WorkflowDetailPage() {
  const { workflowId = '' } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const isViewer = useAuthStore((s) => s.user?.role === 'viewer')

  const [activeCicdTab, setActiveCicdTab] = useState(0)
  const [packingFolder, setPackingFolder] = useState(false)

  const detailQuery = useQuery({
    queryKey: ['workflow', workflowId],
    queryFn: () => workflowsService.getWorkflowDetail(workflowId),
    enabled: Boolean(workflowId),
    refetchInterval: (query) => {
      const wfStatus = query.state.data?.workflow.lastRunStatus
      const anyRunning = query.state.data?.runs.some((r) => r.status === 'running')
      return wfStatus === 'running' || anyRunning ? 2_000 : 10_000
    }
  })

  const runs = useMemo(() => detailQuery.data?.runs ?? [], [detailQuery.data])
  const selectedRunId = searchParams.get('run') || runs[0]?.id || ''
  const activeRun = useMemo(() => runs.find((r) => r.id === selectedRunId) ?? runs[0] ?? null, [runs, selectedRunId])

  const rerunMut = useMutation({
    mutationFn: () => workflowsService.triggerRun(workflowId),
    onSuccess: (run) => {
      void qc.invalidateQueries({ queryKey: ['workflow', workflowId] })
      setSearchParams({ run: run.id })
      toast.success('Đã bắt đầu lượt chạy Workflow mới!')
    },
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Không thể chạy lại Workflow.')
    }
  })

  const uploadRunMut = useMutation({
    mutationFn: (archive: File) => workflowsService.uploadArchiveAndRun(workflowId, archive),
    onSuccess: (run) => {
      void qc.invalidateQueries({ queryKey: ['workflow', workflowId] })
      setSearchParams({ run: run.id })
      toast.success('Đã đẩy gói mã nguồn mới lên và bắt đầu triển khai!')
    },
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Tải gói mã nguồn thất bại.')
    }
  })

  const handleFolderUploadAndRun = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    setPackingFolder(true)
    try {
      const { zipFile, includedCount } = await packFolderFilesToZip(files)
      toast.info(`Đã đóng gói ${includedCount} file, đang đẩy lên server...`)
      uploadRunMut.mutate(zipFile)
    } catch {
      toast.error('Không thể nén thư mục dự án.')
    } finally {
      setPackingFolder(false)
    }
  }

  const downloadGeneratedCicdZip = async () => {
    const cicdFiles = activeRun?.generatedCicd?.files ?? []
    if (cicdFiles.length === 0) return
    const zip = new JSZip()
    for (const f of cicdFiles) {
      zip.file(f.path, f.content)
    }
    const blob = await zip.generateAsync({ type: 'blob' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${detailQuery.data?.workflow.name ?? 'workflow'}-cicd.zip`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  if (detailQuery.isLoading) {
    return (
      <div className='py-24 flex items-center justify-center gap-2 text-sm'>
        <Loader2 size={16} className='animate-spin' /> Đang tải thông tin Workflow...
      </div>
    )
  }

  const workflow = detailQuery.data?.workflow
  if (!workflow) {
    return (
      <div className='space-y-4'>
        <button
          type='button'
          onClick={() => navigate('/workflows')}
          className='flex items-center gap-1.5 text-xs font-bold cursor-pointer'
        >
          <ArrowLeft size={14} /> Danh sách Workflow
        </button>
        <p className='text-sm font-bold'>Không tìm thấy Workflow.</p>
      </div>
    )
  }

  const cicdFiles = activeRun?.generatedCicd?.files ?? []
  const currentCicdFile = cicdFiles[activeCicdTab] ?? cicdFiles[0]
  const folderInputAttrs = { webkitdirectory: '', directory: '' } as Record<string, string>

  return (
    <div className='space-y-6'>
      <button
        type='button'
        onClick={() => navigate('/workflows')}
        className='flex items-center gap-1.5 text-xs font-bold cursor-pointer'
        style={{ color: 'var(--color-muted)' }}
      >
        <ArrowLeft size={14} /> Danh sách Workflow Tự động hoá
      </button>

      {/* Workflow Header Card */}
      <div
        className='rounded-3xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4'
        style={{
          background: 'var(--color-surface)',
          border: '2px solid var(--color-border)',
          boxShadow: 'var(--clay-shadow-md)'
        }}
      >
        <div className='space-y-1.5 min-w-0'>
          <div className='flex items-center gap-2 flex-wrap'>
            <Zap size={20} />
            <h1 className='text-2xl font-extrabold'>{workflow.name}</h1>
          </div>

          <p className='text-xs font-mono truncate' style={{ color: 'var(--color-muted)' }}>
            {workflow.sourceType === 'git'
              ? `${workflow.repoUrl} (${workflow.branch})`
              : 'Nguồn: Đẩy gói code từ máy tính (.ZIP / Folder)'}{' '}
            →{' '}
            {workflow.frontendDeployPath
              ? `BE: ${workflow.deployPath} · FE (Nginx root): ${workflow.frontendDeployPath}/current`
              : workflow.deployPath}
          </p>

          <div className='flex flex-wrap items-center gap-2 pt-1 text-xs font-bold'>
            {workflow.projectId && (
              <Link
                to={`/projects/${workflow.projectId}`}
                className='inline-flex items-center gap-1 px-2.5 py-1 rounded-lg'
                style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
              >
                <Rocket size={12} /> Mở Project Deploy <ExternalLink size={11} />
              </Link>
            )}
            {workflow.httpMonitorId && (
              <Link
                to='/websites'
                className='inline-flex items-center gap-1 px-2.5 py-1 rounded-lg'
                style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
              >
                <Globe size={12} /> Xem Website Monitor <ExternalLink size={11} />
              </Link>
            )}
            <Link
              to='/alerts'
              className='inline-flex items-center gap-1 px-2.5 py-1 rounded-lg'
              style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
            >
              <Bell size={12} /> Xem Luật Cảnh báo <ExternalLink size={11} />
            </Link>
          </div>
        </div>

        {!isViewer && (
          <div className='flex flex-wrap items-center gap-2'>
            {workflow.sourceType === 'upload' && (
              <>
                <label
                  className='inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white cursor-pointer'
                  style={{ background: 'var(--primary)', border: '1.5px solid var(--text)' }}
                >
                  <FolderUp size={14} />
                  {packingFolder || uploadRunMut.isPending ? 'Đang tải...' : 'Đẩy Thư mục mới & Chạy'}
                  <input
                    type='file'
                    multiple
                    {...folderInputAttrs}
                    className='hidden'
                    onChange={(e) => void handleFolderUploadAndRun(e.target.files)}
                  />
                </label>

                <label
                  className='inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                >
                  <Upload size={14} />
                  Đẩy .ZIP mới
                  <input
                    type='file'
                    accept='.zip,application/zip'
                    className='hidden'
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) uploadRunMut.mutate(f)
                    }}
                  />
                </label>
              </>
            )}

            {(workflow.sourceType === 'git' || workflow.hasUploadedArchive) && (
              <button
                type='button'
                disabled={workflow.lastRunStatus === 'running' || rerunMut.isPending}
                onClick={() => rerunMut.mutate()}
                className='flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-extrabold text-white cursor-pointer disabled:opacity-50'
                style={{
                  background: 'var(--cta)',
                  border: '2px solid var(--text)',
                  boxShadow: '2px 2px 0 var(--text)'
                }}
              >
                {rerunMut.isPending ? <Loader2 size={14} className='animate-spin' /> : <Play size={14} />}
                Chạy lại Workflow A→Z
              </button>
            )}
          </div>
        )}
      </div>

      {/* Active Run 8-Stage Pipeline */}
      {activeRun ? (
        <div className='space-y-6'>
          <div
            className='rounded-3xl p-6 space-y-4'
            style={{
              background: 'var(--color-surface)',
              border: '2px solid var(--color-border)',
              boxShadow: 'var(--clay-shadow-md)'
            }}
          >
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <h2 className='text-lg font-extrabold'>Tiến trình 8 Giai đoạn ({formatFromNow(activeRun.startedAt)})</h2>
              {activeRun.prUrl && (
                <a
                  href={activeRun.prUrl}
                  target='_blank'
                  rel='noreferrer'
                  className='inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold text-white'
                  style={{ background: 'var(--primary)' }}
                >
                  Xem Pull Request CI/CD trên GitHub <ExternalLink size={12} />
                </a>
              )}
            </div>

            <div className='grid grid-cols-1 md:grid-cols-2 gap-3'>
              {activeRun.steps.map((stage, idx) => (
                <div
                  key={stage.key}
                  className='rounded-2xl p-3.5 flex items-start gap-3 text-xs'
                  style={{
                    background: 'var(--color-bg)',
                    border: `1.5px solid ${
                      stage.status === 'failed'
                        ? 'var(--color-down)'
                        : stage.status === 'running'
                          ? '#3b82f6'
                          : 'var(--color-border)'
                    }`
                  }}
                >
                  <StageIcon status={stage.status} />
                  <div className='min-w-0 flex-1 space-y-0.5'>
                    <div className='flex items-center justify-between gap-2'>
                      <p className='font-extrabold'>
                        {idx + 1}. {stage.title}
                      </p>
                      {stage.durationMs != null && stage.durationMs > 0 && (
                        <span className='font-mono text-[11px]' style={{ color: 'var(--color-muted)' }}>
                          {(stage.durationMs / 1000).toFixed(1)}s
                        </span>
                      )}
                    </div>
                    {stage.summary && <p style={{ color: 'var(--color-muted)' }}>{stage.summary}</p>}
                    {stage.error && (
                      <p className='font-semibold' style={{ color: 'var(--color-down)' }}>
                        Lỗi: {stage.error}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Embedded Live SSH Deployment Log Stream when Stage 5 ran */}
          {activeRun.deploymentId && workflow.projectId && (
            <DeployLivePanel deploymentId={activeRun.deploymentId} projectId={workflow.projectId} />
          )}

          {/* Generated CI/CD Bundle Preview */}
          {cicdFiles.length > 0 && (
            <div
              className='rounded-3xl p-6 space-y-4'
              style={{
                background: 'var(--color-surface)',
                border: '2px solid var(--color-border)',
                boxShadow: 'var(--clay-shadow-md)'
              }}
            >
              <div className='flex flex-wrap items-center justify-between gap-2'>
                <div>
                  <h3 className='text-base font-extrabold'>
                    Bộ file CI/CD & Hạ tầng tự động sinh ({cicdFiles.length} file)
                  </h3>
                  {activeRun.detectedStack && (
                    <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
                      Stack phát hiện: <b>{activeRun.detectedStack.framework}</b> ({activeRun.detectedStack.language} ·{' '}
                      {activeRun.detectedStack.packageManager})
                    </p>
                  )}
                </div>

                <button
                  type='button'
                  onClick={() => void downloadGeneratedCicdZip()}
                  className='flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer'
                  style={{
                    background: 'var(--cta)',
                    border: '1.5px solid var(--text)',
                    boxShadow: '2px 2px 0 var(--text)'
                  }}
                >
                  <FolderArchive size={14} /> Tải trọn bộ CI/CD (.ZIP)
                </button>
              </div>

              <div className='flex flex-wrap gap-1.5'>
                {cicdFiles.map((f, i) => (
                  <button
                    key={f.path}
                    type='button'
                    onClick={() => setActiveCicdTab(i)}
                    className='px-3 py-1.5 rounded-xl text-xs font-mono font-bold cursor-pointer'
                    style={
                      i === activeCicdTab
                        ? { background: 'var(--primary)', color: '#fff', border: '1.5px solid var(--text)' }
                        : { background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }
                    }
                  >
                    {f.path}
                  </button>
                ))}
              </div>

              {currentCicdFile && (
                <pre
                  className='p-4 rounded-2xl text-xs font-mono overflow-x-auto max-h-80'
                  style={{ background: '#0f172a', color: '#f8fafc' }}
                >
                  {currentCicdFile.content}
                </pre>
              )}
            </div>
          )}

          {/* Run History Selector */}
          {runs.length > 1 && (
            <div
              className='rounded-3xl p-5 space-y-2'
              style={{ background: 'var(--color-surface)', border: '2px solid var(--color-border)' }}
            >
              <h3 className='text-sm font-extrabold'>Lịch sử các lần chạy Workflow ({runs.length})</h3>
              <div className='flex flex-wrap gap-2'>
                {runs.map((r, i) => (
                  <button
                    key={r.id}
                    type='button'
                    onClick={() => setSearchParams({ run: r.id })}
                    className='px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer'
                    style={{
                      background: r.id === activeRun.id ? 'var(--cta)' : 'var(--color-bg)',
                      color: r.id === activeRun.id ? '#fff' : 'var(--color-text)',
                      border: '1.5px solid var(--color-border)'
                    }}
                  >
                    Lần #{runs.length - i} ({r.status} · {formatFromNow(r.startedAt)})
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div
          className='rounded-3xl p-8 text-center text-sm font-semibold'
          style={{ background: 'var(--color-surface)', border: '2px dashed var(--color-border)' }}
        >
          Workflow này chưa có lượt chạy nào. Hãy nhấn nút chạy hoặc tải gói mã nguồn lên ở phía trên.
        </div>
      )}
    </div>
  )
}
