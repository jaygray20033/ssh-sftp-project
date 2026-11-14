import { useEffect, useState } from 'react'
import { Pencil, Loader2 } from 'lucide-react'
import { ModalOverlay, ModalCloseBtn } from '@components/ui'
import type { SftpEntry } from '@lib/types'

interface Props {
  entry: SftpEntry | null
  isRenaming: boolean
  onClose: () => void
  onSubmit: (from: string, newName: string) => void
}

export function RenameModal({ entry, isRenaming, onClose, onSubmit }: Props) {
  const [newName, setNewName] = useState('')

  useEffect(() => {
    if (entry) setNewName(entry.name)
  }, [entry])

  if (!entry) return null

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newName.trim() || newName.trim() === entry.name) return
    onSubmit(entry.path, newName.trim())
  }

  return (
    <ModalOverlay onClose={onClose}>
      <form
        onSubmit={handleSubmit}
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
              style={{ background: 'var(--color-primary-light)', color: 'var(--color-primary)' }}
            >
              <Pencil size={18} />
            </div>
            <div>
              <h2 className='text-base font-extrabold' style={{ color: 'var(--color-text)' }}>
                Đổi tên / Di chuyển
              </h2>
              <p className='text-xs font-mono truncate max-w-64' style={{ color: 'var(--color-muted)' }}>
                {entry.path}
              </p>
            </div>
          </div>
          <ModalCloseBtn onClose={onClose} />
        </div>

        <div className='space-y-1.5'>
          <label className='text-xs font-bold block' style={{ color: 'var(--color-text)' }}>
            Tên mới (hoặc đường dẫn đích đầy đủ)
          </label>
          <input
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className='w-full px-3.5 py-2.5 rounded-xl text-sm font-medium outline-none'
            style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
          />
        </div>

        <div className='flex items-center justify-end gap-2.5 pt-1'>
          <button
            type='button'
            onClick={onClose}
            disabled={isRenaming}
            className='px-4 py-2 rounded-xl text-xs font-bold cursor-pointer'
            style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
          >
            Huỷ
          </button>
          <button
            type='submit'
            disabled={isRenaming || !newName.trim() || newName.trim() === entry.name}
            className='flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer btn-primary disabled:opacity-50'
            style={{ background: 'var(--cta)', boxShadow: 'var(--clay-shadow-btn)' }}
          >
            {isRenaming && <Loader2 size={14} className='animate-spin' />}
            Lưu thay đổi
          </button>
        </div>
      </form>
    </ModalOverlay>
  )
}
