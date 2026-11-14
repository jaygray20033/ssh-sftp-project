import { useEffect, useState } from 'react'
import { FileText, Loader2, Save } from 'lucide-react'
import { toast } from 'sonner'
import { ModalOverlay, ModalCloseBtn } from '@components/ui'
import { sftpService } from '@lib/services/sftp.service'
import type { SftpEntry } from '@lib/types'

interface Props {
  hostId: string
  entry: SftpEntry | null
  onClose: () => void
  onSaved: () => void
}

export function TextEditorModal({ hostId, entry, onClose, onSaved }: Props) {
  const [content, setContent] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    if (!entry) return
    let cancelled = false
    setIsLoading(true)
    sftpService
      .downloadFileBlob(hostId, entry.path)
      .then((blob) => blob.text())
      .then((text) => {
        if (!cancelled) setContent(text)
      })
      .catch((err) => {
        if (!cancelled) {
          toast.error(err instanceof Error ? err.message : 'Không thể đọc nội dung tệp')
          onClose()
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [hostId, entry, onClose])

  if (!entry) return null

  const handleSave = async () => {
    setIsSaving(true)
    try {
      const parentDir = entry.path.substring(0, entry.path.lastIndexOf('/')) || '/'
      const file = new File([content], entry.name, { type: 'text/plain;charset=utf-8' })
      await sftpService.uploadFiles(hostId, parentDir, [file])
      toast.success(`Đã lưu "${entry.name}"`)
      onSaved()
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể lưu tệp')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <ModalOverlay onClose={onClose}>
      <div
        className='w-full max-w-3xl rounded-3xl p-6 flex flex-col gap-4 max-h-[85vh]'
        style={{
          background: 'var(--color-surface)',
          border: '2px solid var(--color-border)',
          boxShadow: 'var(--clay-shadow-lg)'
        }}
      >
        <div className='flex items-center justify-between'>
          <div className='flex items-center gap-3 min-w-0'>
            <div
              className='w-10 h-10 rounded-xl flex items-center justify-center shrink-0'
              style={{ background: 'var(--color-primary-light)', color: 'var(--color-primary)' }}
            >
              <FileText size={18} />
            </div>
            <div className='min-w-0'>
              <h2 className='text-base font-extrabold truncate' style={{ color: 'var(--color-text)' }}>
                {entry.name}
              </h2>
              <p className='text-xs font-mono truncate' style={{ color: 'var(--color-muted)' }}>
                {entry.path}
              </p>
            </div>
          </div>
          <ModalCloseBtn onClose={onClose} />
        </div>

        {isLoading ? (
          <div className='py-20 flex items-center justify-center gap-2'>
            <Loader2 size={18} className='animate-spin' />
            <span className='text-sm font-medium' style={{ color: 'var(--color-muted)' }}>
              Đang tải nội dung tệp...
            </span>
          </div>
        ) : (
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            spellCheck={false}
            className='w-full h-96 p-4 rounded-2xl text-xs font-mono leading-relaxed outline-none resize-y'
            style={{
              background: 'var(--color-bg)',
              border: '1.5px solid var(--color-border)',
              color: 'var(--color-text)'
            }}
          />
        )}

        <div className='flex items-center justify-end gap-2.5'>
          <button
            type='button'
            onClick={onClose}
            disabled={isSaving}
            className='px-4 py-2 rounded-xl text-xs font-bold cursor-pointer'
            style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
          >
            Đóng
          </button>
          <button
            type='button'
            onClick={handleSave}
            disabled={isLoading || isSaving}
            className='flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer btn-primary disabled:opacity-50'
            style={{ background: 'var(--cta)', boxShadow: 'var(--clay-shadow-btn)' }}
          >
            {isSaving ? <Loader2 size={14} className='animate-spin' /> : <Save size={14} />}
            Lưu tệp
          </button>
        </div>
      </div>
    </ModalOverlay>
  )
}
