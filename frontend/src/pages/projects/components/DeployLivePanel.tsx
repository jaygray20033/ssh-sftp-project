import { useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Circle, Loader2, MinusCircle, Square, XCircle } from 'lucide-react'
import { projectsService } from '@lib/services/projects.service'
import { deployLogSocketUrl } from '@lib/terminal-url'
import type { Deployment, DeploymentStatus, DeploymentStep, DeployWsFrame } from '@lib/types'
import { DEPLOY_STATUS_BADGE } from '../constants'
import { useCancelDeployment, useDeploymentDetail } from '../hooks'

const STEP_LABELS: Record<string, string> = {
  clone: 'Clone / Fetch',
  shared: 'Shared & .env',
  install: 'Cài đặt gói',
  build: 'Build',
  release: 'Chuyển symlink',
  restart: 'Khởi động lại',
  health_check: 'Health Check',
  rollback: 'Đổi về bản trước'
}

export function DeployLivePanel({ deploymentId, projectId }: { deploymentId: string; projectId: string }) {
  const qc = useQueryClient()
  const detailQuery = useDeploymentDetail(deploymentId)
  const cancelMut = useCancelDeployment()

  const [wsSteps, setWsSteps] = useState<Map<string, DeploymentStep>>(new Map())
  const [wsLog, setWsLog] = useState<string>('')
  const [wsDoneStatus, setWsDoneStatus] = useState<DeploymentStatus | null>(null)
  const logBoxRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setWsSteps(new Map())
    setWsLog('')
    setWsDoneStatus(null)

    let cancelled = false
    let ws: WebSocket | null = null

    const applyFrame = (frame: DeployWsFrame) => {
      if (frame.type === 'step') {
        setWsSteps((prev) => {
          const next = new Map(prev)
          next.set(frame.step.name, frame.step)
          return next
        })
      } else if (frame.type === 'log') {
        setWsLog((prev) => prev + frame.data)
      } else if (frame.type === 'replay') {
        if (frame.logExcerpt !== undefined) {
          setWsLog(frame.logExcerpt)
        }
        for (const inner of frame.frames) {
          applyFrame(inner)
        }
      } else if (frame.type === 'done') {
        setWsDoneStatus(frame.status)
        void qc.invalidateQueries({ queryKey: ['deployment', deploymentId] })
        void qc.invalidateQueries({ queryKey: ['project-deployments', projectId] })
        void qc.invalidateQueries({ queryKey: ['project', projectId] })
        void qc.invalidateQueries({ queryKey: ['projects'] })
      }
    }

    void (async () => {
      try {
        const { ticket } = await projectsService.createDeployLogTicket(deploymentId)
        if (cancelled) return
        ws = new WebSocket(deployLogSocketUrl(deploymentId, ticket))
        ws.onmessage = (ev) => {
          try {
            applyFrame(JSON.parse(String(ev.data)) as DeployWsFrame)
          } catch {
            // ignore
          }
        }
      } catch {
        // Fallback to REST detailQuery if WS ticket fails
      }
    })()

    return () => {
      cancelled = true
      ws?.close()
    }
  }, [deploymentId, projectId, qc])

  useEffect(() => {
    if (logBoxRef.current) {
      logBoxRef.current.scrollTop = logBoxRef.current.scrollHeight
    }
  }, [wsLog, detailQuery.data?.logExcerpt])

  const deployment: Deployment | undefined = detailQuery.data
  const effectiveStatus: DeploymentStatus = wsDoneStatus ?? deployment?.status ?? 'running'
  const statusBadge = DEPLOY_STATUS_BADGE[effectiveStatus]

  const mergedSteps = useMemo(() => {
    const base = deployment?.steps ?? []
    const map = new Map<string, DeploymentStep>()
    for (const s of base) map.set(s.name, s)
    for (const [k, s] of wsSteps.entries()) map.set(k, s)
    return [...map.values()].sort((a, b) => a.order - b.order)
  }, [deployment?.steps, wsSteps])

  const completedCount = mergedSteps.filter((s) => s.status === 'success' || s.status === 'skipped').length
  const progressPercent = mergedSteps.length > 0 ? Math.round((completedCount / mergedSteps.length) * 100) : 0

  const displayedLog = wsLog || deployment?.logExcerpt || ''

  return (
    <div
      className='rounded-3xl p-5 space-y-4'
      style={{
        background: 'var(--color-surface)',
        border: '2px solid var(--color-border)',
        boxShadow: 'var(--clay-shadow-md)'
      }}
    >
      <div className='flex items-center justify-between flex-wrap gap-3'>
        <div className='flex items-center gap-2.5 flex-wrap'>
          <h3 className='text-sm font-extrabold'>Màn hình tiến trình Deploy</h3>
          <span
            className='inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-bold'
            style={{ background: statusBadge.bg, color: statusBadge.color }}
          >
            {effectiveStatus === 'running' && <Loader2 size={12} className='animate-spin' />}
            {statusBadge.label}
          </span>
          {deployment?.commitSha && (
            <span className='text-xs font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700'>
              commit {deployment.commitSha.slice(0, 7)}
            </span>
          )}
          {deployment?.releaseName && (
            <span className='text-xs font-mono' style={{ color: 'var(--color-muted)' }}>
              release #{deployment.releaseName}
            </span>
          )}
        </div>

        {effectiveStatus === 'running' && (
          <button
            onClick={() => cancelMut.mutate(deploymentId)}
            disabled={cancelMut.isPending}
            className='flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50'
            style={{ background: 'var(--color-down)', border: '1.5px solid var(--text)' }}
          >
            <Square size={12} />
            Huỷ deploy
          </button>
        )}
      </div>

      {/* Progress bar */}
      <div className='w-full h-2.5 rounded-full overflow-hidden' style={{ background: 'var(--color-bg)' }}>
        <div
          className='h-full transition-all duration-300 rounded-full'
          style={{
            width: `${effectiveStatus === 'success' || effectiveStatus === 'rolled_back' ? 100 : progressPercent}%`,
            background:
              effectiveStatus === 'failed'
                ? 'var(--color-down)'
                : effectiveStatus === 'rolled_back'
                  ? '#d97706'
                  : '#22c55e'
          }}
        />
      </div>

      {/* Steps timeline */}
      {mergedSteps.length > 0 && (
        <div className='grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2'>
          {mergedSteps.map((step) => (
            <div
              key={step.name}
              className='rounded-xl px-3 py-2 text-xs'
              style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
            >
              <div className='flex items-center gap-1.5 font-bold truncate'>
                {step.status === 'success' && <CheckCircle2 size={13} style={{ color: '#16a34a' }} />}
                {step.status === 'running' && <Loader2 size={13} className='animate-spin text-blue-600' />}
                {step.status === 'failed' && <XCircle size={13} style={{ color: 'var(--color-down)' }} />}
                {(step.status === 'skipped' || step.status === 'cancelled') && (
                  <MinusCircle size={13} style={{ color: 'var(--color-muted)' }} />
                )}
                {step.status === 'pending' && <Circle size={13} style={{ color: 'var(--color-muted)' }} />}
                <span className='truncate'>{STEP_LABELS[step.name] ?? step.name}</span>
              </div>
              <p className='text-[11px] mt-0.5 font-mono' style={{ color: 'var(--color-muted)' }}>
                {step.durationMs != null ? `${(step.durationMs / 1000).toFixed(1)}s` : step.status}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Live / replayed log console */}
      <div
        ref={logBoxRef}
        className='rounded-2xl p-4 font-mono text-xs overflow-auto h-96 whitespace-pre-wrap break-all leading-relaxed'
        style={{ background: '#0f172a', color: '#e2e8f0', border: '1.5px solid var(--text)' }}
      >
        {displayedLog || 'Đang chờ dữ liệu log từ máy chủ đích...'}
      </div>
    </div>
  )
}
