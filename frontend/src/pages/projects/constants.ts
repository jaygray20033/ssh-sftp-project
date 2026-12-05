import type { DeploymentStatus } from '@lib/types'

export const DEPLOY_STATUS_BADGE: Record<DeploymentStatus, { label: string; color: string; bg: string }> = {
  queued: { label: 'Đang chờ', color: '#64748b', bg: 'var(--color-bg)' },
  running: { label: 'Đang chạy', color: '#2563eb', bg: 'rgba(37,99,235,0.12)' },
  success: { label: 'Thành công', color: '#16a34a', bg: 'rgba(34,197,94,0.12)' },
  failed: { label: 'Thất bại', color: 'var(--color-down)', bg: 'rgba(239,68,68,0.12)' },
  cancelled: { label: 'Đã huỷ', color: '#64748b', bg: 'var(--color-bg)' },
  rolled_back: { label: 'Đã rollback', color: '#d97706', bg: 'rgba(245,158,11,0.14)' }
}
