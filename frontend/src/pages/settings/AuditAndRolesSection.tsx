import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ClipboardList, Loader2, Shield } from 'lucide-react'
import { toast } from 'sonner'
import { ApiError, hostToolsService, usersService } from '@lib/api'
import { formatFromNow } from '@lib/format'
import type { UserRoleType } from '@lib/types'
import { useAuthStore } from '@stores/authStore'

const ROLE_LABELS: Record<string, { label: string; desc: string }> = {
  admin: {
    label: 'Admin',
    desc: 'Toàn quyền vận hành + phân quyền người dùng và xem nhật ký Audit toàn hệ thống.'
  },
  operator: {
    label: 'Operator',
    desc: 'Quyền vận hành đầy đủ trên tài nguyên cá nhân (Deploy, Terminal, SFTP, Snippet, Nginx, Cron, Provision).'
  },
  user: {
    label: 'Operator',
    desc: 'Quyền vận hành đầy đủ trên tài nguyên cá nhân.'
  },
  viewer: {
    label: 'Viewer (Chỉ đọc)',
    desc: 'Chỉ xem biểu đồ metrics, trạng thái hệ thống và xem log trực tiếp; không được mở Terminal hay Deploy.'
  }
}

export function AuditAndRolesSection() {
  const currentUser = useAuthStore((s) => s.user)
  const isAdmin = currentUser?.role === 'admin'
  const [scope, setScope] = useState<'mine' | 'all'>(isAdmin ? 'all' : 'mine')
  const qc = useQueryClient()

  const auditQuery = useQuery({
    queryKey: ['audit-logs', scope],
    queryFn: () => hostToolsService.getAuditLogs({ limit: 40, offset: 0, scope })
  })

  const usersQuery = useQuery({
    queryKey: ['admin', 'users'],
    queryFn: () => usersService.listUsers({ limit: 50, offset: 0 }),
    enabled: isAdmin
  })

  const roleMut = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: UserRoleType }) => usersService.updateUserRole(userId, role),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'users'] })
      void qc.invalidateQueries({ queryKey: ['audit-logs'] })
      toast.success('Đã cập nhật vai trò người dùng.')
    },
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Cập nhật vai trò thất bại.')
    }
  })

  const roleMeta = ROLE_LABELS[currentUser?.role ?? 'operator'] ?? ROLE_LABELS.operator
  const logs = auditQuery.data?.entries ?? []
  const users = usersQuery.data?.entries ?? []

  return (
    <div className='space-y-6'>
      {/* Current User Role Card */}
      <div
        className='rounded-3xl p-5 space-y-2'
        style={{
          background: 'var(--color-surface)',
          border: '2px solid var(--color-border)',
          boxShadow: 'var(--clay-shadow-sm)'
        }}
      >
        <div className='flex items-center gap-2'>
          <Shield size={18} />
          <h2 className='text-base font-extrabold'>Vai trò hiện tại của bạn: {roleMeta.label}</h2>
        </div>
        <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
          {roleMeta.desc}
        </p>
      </div>

      {/* Admin Role Assignment Table */}
      {isAdmin && (
        <div
          className='rounded-3xl p-5 space-y-3'
          style={{
            background: 'var(--color-surface)',
            border: '2px solid var(--color-border)',
            boxShadow: 'var(--clay-shadow-sm)'
          }}
        >
          <h3 className='text-base font-extrabold'>Quản lý phân quyền tài khoản (Admin)</h3>
          {usersQuery.isLoading ? (
            <div className='py-4 flex items-center gap-2 text-xs'>
              <Loader2 size={14} className='animate-spin' /> Đang tải người dùng...
            </div>
          ) : (
            <div className='overflow-x-auto'>
              <table className='w-full text-xs text-left border-collapse'>
                <thead>
                  <tr style={{ borderBottom: '1.5px solid var(--color-border)' }}>
                    <th className='py-2 pr-3 font-extrabold'>Họ tên</th>
                    <th className='py-2 pr-3 font-extrabold'>Email</th>
                    <th className='py-2 text-right font-extrabold'>Vai trò</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => {
                    const normalizedRole: UserRoleType =
                      u.role === 'admin' ? 'admin' : u.role === 'viewer' ? 'viewer' : 'operator'
                    return (
                      <tr key={u.id} style={{ borderBottom: '1px solid var(--color-border)' }}>
                        <td className='py-2.5 pr-3 font-bold'>{u.fullName}</td>
                        <td className='py-2.5 pr-3 font-mono' style={{ color: 'var(--color-muted)' }}>
                          {u.email}
                        </td>
                        <td className='py-2.5 text-right'>
                          <select
                            value={normalizedRole}
                            disabled={roleMut.isPending}
                            onChange={(e) => roleMut.mutate({ userId: u.id, role: e.target.value as UserRoleType })}
                            className='px-2.5 py-1 rounded-lg font-bold'
                            style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                          >
                            <option value='admin'>admin</option>
                            <option value='operator'>operator</option>
                            <option value='viewer'>viewer</option>
                          </select>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Audit Logs Table */}
      <div
        className='rounded-3xl p-5 space-y-3'
        style={{
          background: 'var(--color-surface)',
          border: '2px solid var(--color-border)',
          boxShadow: 'var(--clay-shadow-sm)'
        }}
      >
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div className='flex items-center gap-2'>
            <ClipboardList size={18} />
            <h3 className='text-base font-extrabold'>Nhật ký Audit hành động nhạy cảm</h3>
          </div>

          {isAdmin && (
            <div className='flex gap-1.5 text-xs font-bold'>
              <button
                type='button'
                onClick={() => setScope('all')}
                className='px-3 py-1 rounded-lg cursor-pointer'
                style={{
                  background: scope === 'all' ? 'var(--cta)' : 'var(--color-bg)',
                  color: scope === 'all' ? '#fff' : 'var(--color-text)'
                }}
              >
                Toàn hệ thống
              </button>
              <button
                type='button'
                onClick={() => setScope('mine')}
                className='px-3 py-1 rounded-lg cursor-pointer'
                style={{
                  background: scope === 'mine' ? 'var(--cta)' : 'var(--color-bg)',
                  color: scope === 'mine' ? '#fff' : 'var(--color-text)'
                }}
              >
                Của tôi
              </button>
            </div>
          )}
        </div>

        {auditQuery.isLoading ? (
          <div className='py-6 flex items-center justify-center gap-2 text-xs'>
            <Loader2 size={14} className='animate-spin' /> Đang tải nhật ký audit...
          </div>
        ) : logs.length === 0 ? (
          <p className='text-xs py-4' style={{ color: 'var(--color-muted)' }}>
            Chưa có bản ghi audit nào.
          </p>
        ) : (
          <div className='space-y-2 max-h-96 overflow-y-auto pr-1'>
            {logs.map((entry) => (
              <div
                key={entry.id}
                className='rounded-2xl p-3 text-xs space-y-1'
                style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
              >
                <div className='flex flex-wrap items-center justify-between gap-2'>
                  <span className='font-mono font-extrabold' style={{ color: 'var(--color-primary)' }}>
                    {entry.action}
                  </span>
                  <span style={{ color: 'var(--color-muted)' }}>{formatFromNow(entry.createdAt)}</span>
                </div>
                <p>
                  Đích: <b>{entry.targetLabel ?? entry.targetId ?? entry.targetType}</b>
                  {entry.actorEmail && ` · Thực hiện bởi: ${entry.actorEmail}`}
                  {entry.ipAddress && ` · IP: ${entry.ipAddress}`}
                </p>
                {entry.metadata && Object.keys(entry.metadata).length > 0 && (
                  <p className='font-mono text-[11px] truncate' style={{ color: 'var(--color-muted)' }}>
                    {JSON.stringify(entry.metadata)}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
