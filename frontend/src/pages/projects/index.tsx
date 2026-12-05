import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ExternalLink, GitBranch, Loader2, Pencil, Play, Plus, Rocket, RotateCcw, Trash2 } from 'lucide-react'
import { formatFromNow } from '@lib/format'
import type { Project } from '@lib/types'
import { DEPLOY_STATUS_BADGE } from './constants'
import { ProjectModal } from './components/ProjectModal'
import {
  useCreateProject,
  useDeleteProject,
  useHostsForProjects,
  useProjectPresets,
  useProjects,
  useTriggerDeploy,
  useTriggerRollback,
  useUpdateProject
} from './hooks'

export default function ProjectsPage() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [modalTarget, setModalTarget] = useState<Project | 'new' | null>(null)

  const projectsQuery = useProjects(search)
  const hostsQuery = useHostsForProjects()
  const presetsQuery = useProjectPresets()
  const createMut = useCreateProject()
  const updateMut = useUpdateProject()
  const deleteMut = useDeleteProject()
  const deployMut = useTriggerDeploy()
  const rollbackMut = useTriggerRollback()

  const projects = projectsQuery.data?.entries ?? []
  const hosts = hostsQuery.data?.entries ?? []
  const presets = presetsQuery.data ?? []
  const hostMap = new Map(hosts.map((h) => [h.id, h.name]))

  return (
    <div className='space-y-6'>
      <div className='flex items-center justify-between flex-wrap gap-3'>
        <div>
          <h1 className='text-2xl font-extrabold' style={{ color: 'var(--color-text)' }}>
            Projects & Triển khai Web
          </h1>
          <p className='text-sm mt-0.5 font-medium' style={{ color: 'var(--color-muted)' }}>
            Tự động clone/build/release theo kiến trúc symlink, giữ nhiều bản phát hành và tự động rollback khi lỗi
          </p>
        </div>

        <button
          onClick={() => setModalTarget('new')}
          className='flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer'
          style={{
            background: 'var(--cta)',
            border: '1.5px solid var(--text)',
            boxShadow: '2px 2px 0 var(--text)'
          }}
        >
          <Plus size={15} />
          Tạo Project
        </button>
      </div>

      <div>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder='Tìm kiếm project theo tên, repo URL hoặc đường dẫn...'
          className='w-full max-w-md px-3.5 py-2 rounded-xl text-sm'
          style={{ background: 'var(--color-surface)', border: '1.5px solid var(--color-border)' }}
        />
      </div>

      {projectsQuery.isPending ? (
        <div className='flex items-center justify-center gap-2 py-16'>
          <Loader2 size={16} className='animate-spin' />
          <span className='text-sm'>Đang tải danh sách project...</span>
        </div>
      ) : projects.length === 0 ? (
        <div
          className='rounded-3xl p-12 text-center space-y-2'
          style={{ background: 'var(--color-surface)', border: '2px solid var(--color-border)' }}
        >
          <Rocket size={28} className='mx-auto' style={{ color: 'var(--color-muted)' }} />
          <p className='text-sm font-bold'>Chưa có project nào</p>
          <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
            Tạo project từ preset (Node PM2, Next.js, Docker Compose, Static Nginx, Laravel) để deploy chỉ bằng 1 click.
          </p>
        </div>
      ) : (
        <div className='grid gap-4'>
          {projects.map((p) => {
            const latest = p.latestDeployment
            const badge = latest ? DEPLOY_STATUS_BADGE[latest.status] : null
            const isRunning = latest?.status === 'running'

            return (
              <div
                key={p.id}
                className='rounded-3xl p-5 flex flex-col lg:flex-row lg:items-center gap-4'
                style={{
                  background: 'var(--color-surface)',
                  border: '2px solid var(--color-border)',
                  boxShadow: 'var(--clay-shadow-sm)'
                }}
              >
                <div className='flex-1 min-w-0 space-y-1'>
                  <div className='flex items-center gap-2 flex-wrap'>
                    <button
                      onClick={() => navigate(`/projects/${p.id}`)}
                      className='text-base font-extrabold hover:underline cursor-pointer'
                    >
                      {p.name}
                    </button>
                    <span
                      className='text-[11px] font-mono font-bold px-2 py-0.5 rounded-md'
                      style={{ background: 'var(--color-bg)' }}
                    >
                      {p.preset}
                    </span>
                    {badge && (
                      <span
                        className='text-xs font-bold px-2.5 py-0.5 rounded-lg'
                        style={{ background: badge.bg, color: badge.color }}
                      >
                        {badge.label}
                      </span>
                    )}
                  </div>

                  <p className='text-xs font-mono truncate' style={{ color: 'var(--color-muted)' }}>
                    {p.repoUrl}{' '}
                    <span className='inline-flex items-center gap-0.5'>
                      (<GitBranch size={11} /> {p.branch})
                    </span>
                    {' → '}
                    {p.deployPath}
                  </p>

                  <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
                    Host: <strong>{hostMap.get(p.hostId) ?? p.hostId}</strong>
                    {p.currentRelease && ` · Release hiện tại: #${p.currentRelease}`}
                    {latest &&
                      ` · Lần chạy gần nhất: ${formatFromNow(latest.startedAt)}${
                        latest.commitSha ? ` (${latest.commitSha.slice(0, 7)})` : ''
                      }`}
                  </p>
                </div>

                <div className='flex items-center gap-2 flex-wrap'>
                  <button
                    disabled={isRunning || deployMut.isPending}
                    onClick={async () => {
                      const dep = await deployMut.mutateAsync(p.id)
                      navigate(`/projects/${p.id}?deployment=${dep.id}`)
                    }}
                    className='flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50'
                    style={{
                      background: 'var(--cta)',
                      border: '1.5px solid var(--text)',
                      boxShadow: '2px 2px 0 var(--text)'
                    }}
                  >
                    <Play size={13} />
                    Deploy
                  </button>

                  <button
                    disabled={isRunning || rollbackMut.isPending}
                    onClick={async () => {
                      if (!window.confirm(`Rollback project "${p.name}" về bản release liền trước?`)) return
                      const dep = await rollbackMut.mutateAsync({ projectId: p.id })
                      navigate(`/projects/${p.id}?deployment=${dep.id}`)
                    }}
                    className='flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50'
                    style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                  >
                    <RotateCcw size={13} />
                    Rollback
                  </button>

                  <button
                    onClick={() => navigate(`/projects/${p.id}`)}
                    className='flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer'
                    style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                  >
                    <ExternalLink size={13} />
                    Chi tiết
                  </button>

                  <button
                    onClick={() => setModalTarget(p)}
                    aria-label='Sửa project'
                    className='p-2 rounded-xl cursor-pointer'
                    style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                  >
                    <Pencil size={14} />
                  </button>

                  <button
                    onClick={() => {
                      if (window.confirm(`Xoá project "${p.name}" và lịch sử deploy trong ShellDeck?`)) {
                        deleteMut.mutate(p.id)
                      }
                    }}
                    aria-label='Xoá project'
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

      {modalTarget && (
        <ProjectModal
          project={modalTarget === 'new' ? null : modalTarget}
          hosts={hosts}
          presets={presets}
          saving={createMut.isPending || updateMut.isPending}
          onClose={() => setModalTarget(null)}
          onCreate={async (body) => {
            await createMut.mutateAsync(body)
            setModalTarget(null)
          }}
          onUpdate={async (id, body) => {
            await updateMut.mutateAsync({ id, body })
            setModalTarget(null)
          }}
        />
      )}
    </div>
  )
}
