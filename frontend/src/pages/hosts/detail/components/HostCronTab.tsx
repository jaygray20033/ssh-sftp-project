import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Clock, Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { ApiError, hostToolsService } from '@lib/api'
import type { CronJobItem } from '@lib/types'
import { useAuthStore } from '@stores/authStore'

const CRON_PRESETS = [
  { label: 'Mỗi 5 phút', expr: '*/5 * * * *' },
  { label: 'Mỗi giờ', expr: '0 * * * *' },
  { label: '02:00 sáng hàng ngày', expr: '0 2 * * *' },
  { label: 'Chủ nhật hàng tuần', expr: '0 3 * * 0' },
  { label: 'Khi khởi động (@reboot)', expr: '@reboot' }
]

export function HostCronTab({ hostId }: { hostId: string }) {
  const isViewer = useAuthStore((s) => s.user?.role === 'viewer')
  const qc = useQueryClient()

  const [editingId, setEditingId] = useState<string | null>(null)
  const [label, setLabel] = useState('')
  const [expression, setExpression] = useState('0 2 * * *')
  const [command, setCommand] = useState('')

  const cronQuery = useQuery({
    queryKey: ['host', hostId, 'cron'],
    queryFn: () => hostToolsService.getCronJobs(hostId)
  })

  const createMut = useMutation({
    mutationFn: () =>
      hostToolsService.createCronJob(hostId, {
        expression: expression.trim(),
        command: command.trim(),
        label: label.trim() || null,
        enabled: true
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['host', hostId, 'cron'] })
      setLabel('')
      setCommand('')
      toast.success('Đã thêm cron job vào crontab.')
    },
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Thêm cron job thất bại.')
    }
  })

  const updateMut = useMutation({
    mutationFn: ({
      jobId,
      body
    }: {
      jobId: string
      body: { expression?: string; command?: string; label?: string | null; enabled?: boolean }
    }) => hostToolsService.updateCronJob(hostId, jobId, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['host', hostId, 'cron'] })
      setEditingId(null)
      setLabel('')
      setCommand('')
      toast.success('Đã cập nhật cron job.')
    },
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Cập nhật cron job thất bại.')
    }
  })

  const deleteMut = useMutation({
    mutationFn: (jobId: string) => hostToolsService.deleteCronJob(hostId, jobId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['host', hostId, 'cron'] })
      toast.success('Đã xoá cron job.')
    },
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Xoá cron job thất bại.')
    }
  })

  const startEdit = (job: CronJobItem) => {
    setEditingId(job.id)
    setLabel(job.label ?? '')
    setExpression(job.expression)
    setCommand(job.command)
  }

  const jobs = cronQuery.data?.jobs ?? []

  return (
    <div className='space-y-6'>
      {/* Add / Edit Form */}
      {!isViewer && (
        <div
          className='rounded-3xl p-5 space-y-4'
          style={{ background: 'var(--color-surface)', border: '2px solid var(--color-border)' }}
        >
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <h3 className='text-base font-extrabold flex items-center gap-2'>
              <Clock size={18} />
              {editingId ? `Sửa Cron Job (${editingId})` : 'Thêm Cron Job mới'}
            </h3>
            <div className='flex flex-wrap gap-1.5'>
              {CRON_PRESETS.map((p) => (
                <button
                  key={p.expr}
                  type='button'
                  onClick={() => setExpression(p.expr)}
                  className='px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer'
                  style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className='grid grid-cols-1 sm:grid-cols-3 gap-3'>
            <div>
              <label className='block text-xs font-bold mb-1'>Ghi chú tên tác vụ</label>
              <input
                type='text'
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder='Backup database hàng đêm'
                className='w-full px-3 py-2 rounded-xl text-xs'
                style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
              />
            </div>

            <div>
              <label className='block text-xs font-bold mb-1'>Biểu thức Cron (5 trường hoặc @daily)</label>
              <input
                type='text'
                value={expression}
                onChange={(e) => setExpression(e.target.value)}
                placeholder='0 2 * * *'
                className='w-full px-3 py-2 rounded-xl text-xs font-mono'
                style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
              />
            </div>

            <div>
              <label className='block text-xs font-bold mb-1'>Lệnh thực thi</label>
              <input
                type='text'
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                placeholder='/usr/local/bin/backup.sh >> /var/log/backup.log 2>&1'
                className='w-full px-3 py-2 rounded-xl text-xs font-mono'
                style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
              />
            </div>
          </div>

          <div className='flex justify-end gap-2'>
            {editingId && (
              <button
                type='button'
                onClick={() => {
                  setEditingId(null)
                  setLabel('')
                  setCommand('')
                }}
                className='px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer'
                style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
              >
                Huỷ sửa
              </button>
            )}
            <button
              type='button'
              disabled={!expression.trim() || !command.trim() || createMut.isPending || updateMut.isPending}
              onClick={() => {
                if (editingId) {
                  updateMut.mutate({
                    jobId: editingId,
                    body: { expression: expression.trim(), command: command.trim(), label: label.trim() || null }
                  })
                } else {
                  createMut.mutate()
                }
              }}
              className='flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50'
              style={{
                background: 'var(--cta)',
                border: '1.5px solid var(--text)',
                boxShadow: '2px 2px 0 var(--text)'
              }}
            >
              <Plus size={14} />
              {editingId ? 'Lưu cập nhật' : 'Thêm vào Crontab'}
            </button>
          </div>
        </div>
      )}

      {/* Jobs List */}
      <div
        className='rounded-3xl p-5 space-y-3'
        style={{ background: 'var(--color-surface)', border: '2px solid var(--color-border)' }}
      >
        <h3 className='text-base font-extrabold'>Danh sách Crontab của user hiện tại ({jobs.length})</h3>

        {cronQuery.isLoading ? (
          <div className='py-8 flex items-center justify-center gap-2 text-xs'>
            <Loader2 size={15} className='animate-spin' /> Đang đọc crontab...
          </div>
        ) : jobs.length === 0 ? (
          <p className='text-xs py-4' style={{ color: 'var(--color-muted)' }}>
            Chưa có cron job nào trong crontab của tài khoản SSH này.
          </p>
        ) : (
          <div className='space-y-2'>
            {jobs.map((job) => (
              <div
                key={job.id}
                className='rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs'
                style={{
                  background: 'var(--color-bg)',
                  border: '1.5px solid var(--color-border)',
                  opacity: job.enabled ? 1 : 0.65
                }}
              >
                <div className='space-y-0.5 min-w-0 flex-1'>
                  <div className='flex items-center gap-2 flex-wrap'>
                    <span
                      className='px-2.5 py-0.5 rounded-lg font-mono font-extrabold'
                      style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}
                    >
                      {job.expression}
                    </span>
                    {job.label && <span className='font-bold'>{job.label}</span>}
                    {!job.enabled && (
                      <span className='text-[11px] font-bold' style={{ color: 'var(--color-muted)' }}>
                        (Tạm tắt)
                      </span>
                    )}
                  </div>
                  <p className='font-mono truncate' style={{ color: 'var(--color-muted)' }}>
                    {job.command}
                  </p>
                </div>

                {!isViewer && (
                  <div className='flex items-center gap-2'>
                    <label className='flex items-center gap-1 font-bold cursor-pointer'>
                      <input
                        type='checkbox'
                        checked={job.enabled}
                        onChange={(e) => updateMut.mutate({ jobId: job.id, body: { enabled: e.target.checked } })}
                      />
                      Bật
                    </label>
                    <button
                      type='button'
                      onClick={() => startEdit(job)}
                      className='p-2 rounded-lg cursor-pointer'
                      style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type='button'
                      onClick={() => window.confirm('Xoá dòng cron job này?') && deleteMut.mutate(job.id)}
                      className='p-2 rounded-lg cursor-pointer'
                      style={{ color: 'var(--color-down)', border: '1px solid var(--color-border)' }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
