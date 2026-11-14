import { useEffect, useState } from 'react'
import { Trash2, Loader2 } from 'lucide-react'
import { ModalOverlay, ModalCloseBtn } from '@components/ui'
import type { SftpEntry } from '@lib/types'

interface Props {
  entry: SftpEntry | null
  isDeleting: boolean
  onClose: () => void
  onConfirm: (recursive: boolean) => void
}

export function DeleteEntryModal({ entry, isDeleting, onClose, onConfirm }: Props) {
  const [recursive, setRecursive] = useState(true)

  useEffect(() => {
    setRecursive(entry?.type === 'directory')
  }, [entry])

  if (!entry) return null

  const isDir = entry.type === 'directory'

  return (
    <ModalOverlay onClose={onClose}>
      <div
        className='w-full max-w-md rounded-3xl p-6 space-y-5'
        style={{
          background: 'var(--color-surface)',
          border: '2px solid var(--color-border)',
          boxShadow: 'var(--clay-shadow-lg)'
        }}
      >
        <div className='flex items-center justify-between'>
          <div className='flex items-center gap-3'>
            <div
              className='w-10 h-10 rounded-xl flex items-center justify-center'
              style={{ background: 'rgba(239,68,68,0.12)', color: 'var(--color-down)' }}
            >
              <Trash2 size={18} />
            </div>
            <div>
              <h2 className='text-base font-extrabold' style={{ color: 'var(--color-text)' }}>
                Xác nhận xoá {isDir ? 'thư mục' : 'tệp'}
              </h2>
              <p className='text-xs font-mono truncate max-w-64' style={{ color: 'var(--color-muted)' }}>
                {entry.path}
              </p>
            </div>
          </div>
          <ModalCloseBtn onClose={onClose} />
        </div>

        <p className='text-xs leading-relaxed' style={{ color: 'var(--color-muted)' }}>
          Bạn có chắc chắn muốn xoá vĩnh viễn <strong style={{ color: 'var(--color-text)' }}>{entry.name}</strong> trên
          máy chủ từ xa? Thao tác này không thể hoàn tác.
        </p>

        {isDir && (
          <label className='flex items-center gap-2.5 text-xs font-semibold cursor-pointer select-none'>
            <input
              type='checkbox'
              checked={recursive}
              onChange={(e) => setRecursive(e.target.checked)}
              className='rounded cursor-pointer'
            />
            <span>Xoá đệ quy toàn bộ tệp và thư mục con bên trong</span>
          </label>
        )}

        <div className='flex items-center justify-end gap-2.5 pt-1'>
          <button
            type='button'
            onClick={onClose}
            disabled={isDeleting}
            className='px-4 py-2 rounded-xl text-xs font-bold cursor-pointer'
            style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
          >
            Huỷ
          </button>
          <button
            type='button'
            onClick={() => onConfirm(isDir ? recursive : false)}
            disabled={isDeleting}
            className='flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer'
            style={{ background: 'var(--color-down)', boxShadow: 'var(--clay-shadow-btn)' }}
          >
            {isDeleting && <Loader2 size={14} className='animate-spin' />}
            Xoá vĩnh viễn
          </button>
        </div>
      </div>
    </ModalOverlay>
  )
}
