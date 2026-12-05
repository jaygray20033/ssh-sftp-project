import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  GitBranch,
  KeyRound,
  Loader2,
  Pencil,
  Play,
  RotateCcw,
  ShieldCheck,
  Wand2,
  Webhook
} from 'lucide-react'
import { toast } from 'sonner'
import { formatFromNow } from '@lib/format'
import type { CheckRepoAccessResult } from '@lib/types'
import { DEPLOY_STATUS_BADGE } from '../constants'
import { DeployLivePanel } from '../components/DeployLivePanel'
import { ProjectModal } from '../components/ProjectModal'
import {
  useCheckRepoAccess,
  useGenerateDeployKey,
  useHostsForProjects,
  useProject,
  useProjectDeployments,
  useProjectPresets,
  useTriggerDeploy,
  useTriggerRollback,
  useUpdateProject
} from '../hooks'

export default function ProjectDetailPage() {
  const { projectId = '' } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()

  const projectQuery = useProject(projectId)
  const deploymentsQuery = useProjectDeployments(projectId)
  const hostsQuery = useHostsForProjects()
  const presetsQuery = useProjectPresets()

  const deployMut = useTriggerDeploy()
  const rollbackMut = useTriggerRollback()
  const genKeyMut = useGenerateDeployKey()
  const checkRepoMut = useCheckRepoAccess()
  const updateMut = useUpdateProject()

  const [editing, setEditing] = useState(false)
  const [repoCheckResult, setRepoCheckResult] = useState<CheckRepoAccessResult | null>(null)

  const deployments = useMemo(() => deploymentsQuery.data?.entries ?? [], [deploymentsQuery.data])
  const selectedDeploymentId = searchParams.get('deployment') || deployments[0]?.id || null

  useEffect(() => {
    if (!searchParams.get('deployment') && deployments[0]?.id) {
      setSearchParams({ deployment: deployments[0].id }, { replace: true })
    }
  }, [deployments, searchParams, setSearchParams])

  const project = projectQuery.data
  const webhookEndpoint = `${window.location.origin}/api/v1/webhooks/github/${projectId}`

  const copyText = async (value: string, label: string) => {
    await navigator.clipboard.writeText(value)
    toast.success(`Đã sao chép ${label}`)
  }

  if (projectQuery.isPending) {
    return (
      <div className='flex items-center justify-center gap-2 py-24'>
        <Loader2 size={16} className='animate-spin' />
        <span className='text-sm'>Đang tải thông tin project...</span>
      </div>
    )
  }

  if (projectQuery.isError || !project) {
    return (
      <div className='space-y-4'>
        <button
          onClick={() => navigate('/projects')}
          className='flex items-center gap-1.5 text-xs font-bold cursor-pointer'
          style={{ color: 'var(--color-muted)' }}
        >
          <ArrowLeft size={14} /> Danh sách Projects
        </button>
        <div
          className='rounded-2xl p-4 text-sm font-semibold'
          style={{ background: 'rgba(239,68,68,0.08)', border: '1.5px solid var(--color-down)' }}
        >
          Không tìm thấy project hoặc bạn không có quyền truy cập.
        </div>
      </div>
    )
  }

  const isRunning = deployments[0]?.status === 'running'

  return (
    <div className='space-y-6'>
      <button
        onClick={() => navigate('/projects')}
        className='flex items-center gap-1.5 text-xs font-bold cursor-pointer'
        style={{ color: 'var(--color-muted)' }}
      >
        <ArrowLeft size={14} /> Danh sách Projects
      </button>

      {/* Header card */}
      <div
        className='rounded-3xl p-5 flex flex-col lg:flex-row lg:items-center gap-4'
        style={{
          background: 'var(--color-surface)',
          border: '2px solid var(--color-border)',
          boxShadow: 'var(--clay-shadow-md)'
        }}
      >
        <div className='flex-1 min-w-0 space-y-1'>
          <div className='flex items-center gap-2 flex-wrap'>
            <h1 className='text-2xl font-extrabold'>{project.name}</h1>
            <span
              className='text-xs font-mono font-bold px-2.5 py-0.5 rounded-lg'
              style={{ background: 'var(--color-bg)' }}
            >
              {project.preset}
            </span>
          </div>
          <p className='text-xs font-mono truncate' style={{ color: 'var(--color-muted)' }}>
            {project.repoUrl} (<GitBranch size={11} className='inline' /> {project.branch}) → {project.deployPath}
          </p>
          <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
            Giữ {project.keepReleases} bản release
            {project.currentRelease && ` · Đang trỏ: releases/${project.currentRelease}`}
            {project.hasEnv && ` · ${project.envKeys.length} biến .env đã mã hoá`}
          </p>
        </div>

        <div className='flex items-center gap-2 flex-wrap'>
          <button
            disabled={isRunning || deployMut.isPending}
            onClick={async () => {
              const dep = await deployMut.mutateAsync(project.id)
              setSearchParams({ deployment: dep.id })
            }}
            className='flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50'
            style={{
              background: 'var(--cta)',
              border: '1.5px solid var(--text)',
              boxShadow: '2px 2px 0 var(--text)'
            }}
          >
            <Play size={14} />
            Deploy ngay
          </button>

          <button
            disabled={isRunning || rollbackMut.isPending}
            onClick={async () => {
              if (!window.confirm('Rollback về bản release liền trước?')) return
              const dep = await rollbackMut.mutateAsync({ projectId: project.id })
              setSearchParams({ deployment: dep.id })
            }}
            className='flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50'
            style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
          >
            <RotateCcw size={14} />
            Rollback
          </button>

          <button
            onClick={() => navigate(`/generator?projectId=${project.id}`)}
            className='flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer'
            style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
          >
            <Wand2 size={14} />
            Tự sinh CI/CD
          </button>

          <button
            onClick={() => setEditing(true)}
            className='flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer'
            style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
          >
            <Pencil size={14} />
            Cấu hình
          </button>
        </div>
      </div>

      {/* Deploy Key (D08) & GitHub Webhook (D09) cards */}
      <div className='grid lg:grid-cols-2 gap-4'>
        <div
          className='rounded-3xl p-5 space-y-3'
          style={{ background: 'var(--color-surface)', border: '2px solid var(--color-border)' }}
        >
          <div className='flex items-center justify-between gap-2 flex-wrap'>
            <div className='flex items-center gap-2'>
              <KeyRound size={16} />
              <h2 className='text-sm font-extrabold'>Deploy Key SSH (cho Repo Private)</h2>
            </div>
            <div className='flex items-center gap-2'>
              <button
                onClick={async () => {
                  const res = await checkRepoMut.mutateAsync(project.id)
                  setRepoCheckResult(res)
                }}
                disabled={checkRepoMut.isPending}
                className='flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer'
                style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
              >
                {checkRepoMut.isPending ? <Loader2 size={12} className='animate-spin' /> : <ShieldCheck size={12} />}
                Kiểm tra truy cập repo
              </button>
              <button
                onClick={() => genKeyMut.mutate(project.id)}
                disabled={genKeyMut.isPending}
                className='px-2.5 py-1.5 rounded-xl text-xs font-bold text-white cursor-pointer'
                style={{ background: 'var(--cta)', border: '1.5px solid var(--text)' }}
              >
                {project.deployKeyPublic ? 'Sinh lại khoá' : 'Sinh khoá trên Host'}
              </button>
            </div>
          </div>

          <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
            Khoá riêng (<span className='font-mono'>ed25519</span>) được sinh trực tiếp trên VPS đích và không bao giờ
            rời khỏi máy chủ. Hãy dán Public Key bên dưới vào <strong>GitHub → Settings → Deploy keys</strong> (chỉ
            quyền đọc).
          </p>

          {project.deployKeyPublic && (
            <div className='flex items-center gap-2'>
              <input
                readOnly
                value={project.deployKeyPublic}
                className='flex-1 px-3 py-1.5 rounded-xl text-xs font-mono'
                style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
              />
              <button
                onClick={() => void copyText(project.deployKeyPublic!, 'Public Key')}
                className='p-2 rounded-xl cursor-pointer'
                style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
              >
                <Copy size={13} />
              </button>
            </div>
          )}

          {repoCheckResult && (
            <div
              className='rounded-xl px-3 py-2 text-xs font-semibold flex items-center gap-2'
              style={{
                background: repoCheckResult.ok ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.08)',
                color: repoCheckResult.ok ? '#16a34a' : 'var(--color-down)'
              }}
            >
              {repoCheckResult.ok ? (
                <>
                  <CheckCircle2 size={14} />
                  Kết nối thành công!{' '}
                  {repoCheckResult.branchFound
                    ? `Nhánh "${project.branch}" ở commit ${repoCheckResult.commitSha?.slice(0, 7)}`
                    : `Không thấy nhánh "${project.branch}" trên remote`}
                </>
              ) : (
                <span>
                  [{repoCheckResult.code}] {repoCheckResult.message}
                </span>
              )}
            </div>
          )}
        </div>

        <div
          className='rounded-3xl p-5 space-y-3'
          style={{ background: 'var(--color-surface)', border: '2px solid var(--color-border)' }}
        >
          <div className='flex items-center gap-2'>
            <Webhook size={16} />
            <h2 className='text-sm font-extrabold'>Tự động Deploy khi Push GitHub</h2>
            <span
              className='text-[11px] font-bold px-2 py-0.5 rounded-md'
              style={{
                background: project.hasWebhookSecret ? 'rgba(34,197,94,0.12)' : 'var(--color-bg)',
                color: project.hasWebhookSecret ? '#16a34a' : 'var(--color-muted)'
              }}
            >
              {project.hasWebhookSecret ? 'Đã đặt Secret' : 'Chưa đặt Secret'}
            </span>
          </div>

          <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
            Thêm Payload URL dưới đây vào <strong>GitHub → Settings → Webhooks</strong> (Content type:{' '}
            <span className='font-mono'>application/json</span>, sự kiện{' '}
            <span className='font-mono'>Just the push event</span>) cùng <strong>Webhook Secret</strong> trong cấu hình
            project.
          </p>

          <div className='flex items-center gap-2'>
            <input
              readOnly
              value={webhookEndpoint}
              className='flex-1 px-3 py-1.5 rounded-xl text-xs font-mono'
              style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
            />
            <button
              onClick={() => void copyText(webhookEndpoint, 'Webhook URL')}
              className='p-2 rounded-xl cursor-pointer'
              style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
            >
              <Copy size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* Live / Selected Deployment Panel */}
      {selectedDeploymentId && <DeployLivePanel deploymentId={selectedDeploymentId} projectId={project.id} />}

      {/* Deployment History */}
      <div
        className='rounded-3xl overflow-hidden'
        style={{
          background: 'var(--color-surface)',
          border: '2px solid var(--color-border)',
          boxShadow: 'var(--clay-shadow-sm)'
        }}
      >
        <div className='px-5 py-3.5 font-extrabold text-sm' style={{ borderBottom: '1.5px solid var(--color-border)' }}>
          Lịch sử Deploy ({deploymentsQuery.data?.total_count ?? deployments.length})
        </div>

        {deployments.length === 0 ? (
          <p className='p-6 text-xs text-center' style={{ color: 'var(--color-muted)' }}>
            Chưa có lần deploy nào. Bấm "Deploy ngay" ở trên để bắt đầu!
          </p>
        ) : (
          <div className='overflow-x-auto'>
            <table className='w-full text-left text-xs'>
              <thead>
                <tr style={{ background: 'var(--color-bg)', borderBottom: '1px solid var(--color-border)' }}>
                  <th className='px-4 py-2.5 font-bold'>Trạng thái</th>
                  <th className='px-4 py-2.5 font-bold'>Nguồn kích hoạt</th>
                  <th className='px-4 py-2.5 font-bold'>Commit / Release</th>
                  <th className='px-4 py-2.5 font-bold'>Thời điểm</th>
                  <th className='px-4 py-2.5 font-bold'>Thời lượng</th>
                  <th className='px-4 py-2.5 font-bold text-right'>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {deployments.map((dep) => {
                  const badge = DEPLOY_STATUS_BADGE[dep.status]
                  const active = dep.id === selectedDeploymentId
                  return (
                    <tr
                      key={dep.id}
                      style={{
                        borderBottom: '1px solid var(--color-border)',
                        background: active ? 'rgba(59,130,246,0.06)' : undefined
                      }}
                    >
                      <td className='px-4 py-2.5'>
                        <span
                          className='px-2.5 py-0.5 rounded-lg font-bold'
                          style={{ background: badge.bg, color: badge.color }}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className='px-4 py-2.5 font-semibold'>
                        {dep.isRollback
                          ? 'Rollback thủ công'
                          : dep.triggeredBy === 'webhook'
                            ? 'GitHub Webhook'
                            : 'Thủ công'}
                      </td>
                      <td className='px-4 py-2.5 font-mono'>
                        {dep.commitSha ? dep.commitSha.slice(0, 7) : '—'}
                        {dep.releaseName ? ` · #${dep.releaseName}` : ''}
                      </td>
                      <td className='px-4 py-2.5' style={{ color: 'var(--color-muted)' }}>
                        {formatFromNow(dep.startedAt)}
                      </td>
                      <td className='px-4 py-2.5 font-mono'>
                        {dep.durationMs != null ? `${(dep.durationMs / 1000).toFixed(1)}s` : '—'}
                      </td>
                      <td className='px-4 py-2.5 text-right space-x-2'>
                        <button
                          onClick={() => setSearchParams({ deployment: dep.id })}
                          className='px-2.5 py-1 rounded-lg font-bold cursor-pointer'
                          style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
                        >
                          Xem log
                        </button>
                        {dep.releaseName && dep.releaseName !== project.currentRelease && !isRunning && (
                          <button
                            onClick={async () => {
                              if (!window.confirm(`Chuyển symlink current về bản release #${dep.releaseName}?`)) return
                              const rb = await rollbackMut.mutateAsync({
                                projectId: project.id,
                                targetRelease: dep.releaseName!
                              })
                              setSearchParams({ deployment: rb.id })
                            }}
                            className='px-2.5 py-1 rounded-lg font-bold cursor-pointer'
                            style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
                          >
                            Về bản này
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing && (
        <ProjectModal
          project={project}
          hosts={hostsQuery.data?.entries ?? []}
          presets={presetsQuery.data ?? []}
          saving={updateMut.isPending}
          onClose={() => setEditing(false)}
          onCreate={async () => {}}
          onUpdate={async (id, body) => {
            await updateMut.mutateAsync({ id, body })
            setEditing(false)
          }}
        />
      )}
    </div>
  )
}
