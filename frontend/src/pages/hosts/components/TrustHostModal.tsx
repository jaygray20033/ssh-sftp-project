import { ShieldAlert, ShieldCheck, Loader2 } from 'lucide-react'
import { ModalOverlay, ModalCloseBtn } from '@components/ui'
import { useHosts } from '../hooks'

export function TrustHostModal() {
  const { trustDialog, closeTrustDialog, confirmTrustHostKey, isTrusting } = useHosts()

  if (!trustDialog) return null

  const { host, fingerprint, isChanged } = trustDialog

  return (
    <ModalOverlay onClose={closeTrustDialog}>
      <div
        className='w-full max-w-md rounded-3xl p-6 space-y-5'
        style={{
          background: 'var(--color-surface)',
          border: '2px solid var(--color-border)',
          boxShadow: 'var(--clay-shadow-lg)'
        }}
      >
        <div className='flex items-start justify-between gap-3'>
          <div className='flex items-center gap-3'>
            <div
              className='w-10 h-10 rounded-xl flex items-center justify-center shrink-0'
              style={{
                background: isChanged ? 'rgba(239,68,68,0.12)' : 'var(--color-primary-light)',
                color: isChanged ? 'var(--color-down)' : 'var(--color-primary)'
              }}
            >
              {isChanged ? <ShieldAlert size={20} /> : <ShieldCheck size={20} />}
            </div>
            <div>
              <h2 className='text-base font-extrabold' style={{ color: 'var(--color-text)' }}>
                {isChanged ? 'Cảnh báo: Host key đã thay đổi!' : 'Tin tưởng host này?'}
              </h2>
              <p className='text-xs font-mono' style={{ color: 'var(--color-muted)' }}>
                {host.username}@{host.hostname}:{host.port}
              </p>
            </div>
          </div>
          <ModalCloseBtn onClose={closeTrustDialog} />
        </div>

        <p className='text-xs leading-relaxed' style={{ color: 'var(--color-muted)' }}>
          {isChanged
            ? 'Fingerprint của máy chủ khác với giá trị đã lưu trước đó. Hãy kiểm tra kỹ với quản trị viên máy chủ trước khi chấp nhận để tránh tấn công MITM.'
            : 'Máy chủ SSH này chưa được xác thực fingerprint. Hãy kiểm tra mã SHA256 bên dưới trước khi tin tưởng và kết nối.'}
        </p>

        {isChanged && host.hostKeyFingerprint && (
          <div className='space-y-1'>
            <span className='text-xs font-bold' style={{ color: 'var(--color-muted)' }}>
              Fingerprint cũ đã lưu:
            </span>
            <div
              className='px-3 py-2 rounded-xl text-xs font-mono break-all'
              style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
            >
              {host.hostKeyFingerprint}
            </div>
          </div>
        )}

        <div className='space-y-1'>
          <span className='text-xs font-bold' style={{ color: 'var(--color-text)' }}>
            Fingerprint SHA256 nhận được:
          </span>
          <div
            className='px-3 py-2.5 rounded-xl text-xs font-mono break-all font-semibold'
            style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
          >
            {fingerprint}
          </div>
        </div>

        <div className='flex items-center justify-end gap-2.5 pt-1'>
          <button
            type='button'
            onClick={closeTrustDialog}
            disabled={isTrusting}
            className='px-4 py-2 rounded-xl text-xs font-bold cursor-pointer'
            style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
          >
            Huỷ
          </button>
          <button
            type='button'
            onClick={confirmTrustHostKey}
            disabled={isTrusting}
            className='flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer btn-primary'
            style={{ background: 'var(--cta)', boxShadow: 'var(--clay-shadow-btn)' }}
          >
            {isTrusting && <Loader2 size={14} className='animate-spin' />}
            Tin tưởng & Lưu
          </button>
        </div>
      </div>
    </ModalOverlay>
  )
}
