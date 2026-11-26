import { useState } from 'react'
import { ArrowDown, ArrowUp, Download, File, Folder, Pencil, Trash2, FileText } from 'lucide-react'
import type { SftpEntry } from '@lib/types'
import { formatBytes, formatDateTime } from '@lib/format'
import { REMOTE_DRAG_TYPE, fullPath, isProbablyText } from '../utils'

interface FileTableProps {
  dir: string
  entries: SftpEntry[]
  onOpenDir: (entry: SftpEntry) => void
  onDownload: (entry: SftpEntry) => void
  onEdit: (entry: SftpEntry) => void
  onRename: (entry: SftpEntry) => void
  onDelete: (entry: SftpEntry) => void
}

type SortKey = 'name' | 'size' | 'modifiedAt'

// Name keeps a hard minimum (minmax(9rem,…)) so it can never collapse to zero
// in the narrow half of the two-panel layout; smaller panels scroll instead.
const grid = 'grid grid-cols-[minmax(9rem,2fr)_4.5rem_8.5rem_7rem_4.5rem_7rem] gap-2 items-center'

const actionBtn = 'w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer shrink-0 hover:opacity-70'

const actionStyle = {
  background: 'var(--color-bg)',
  border: '1.5px solid var(--color-border)',
  color: 'var(--color-text)'
}

export function FileTable({ dir, entries, onOpenDir, onDownload, onEdit, onRename, onDelete }: FileTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>('name')
  const [sortAsc, setSortAsc] = useState(true)

  // Sort like WinSCP: click a header toggles asc/desc; directories stay first.
  const sorted = [...entries].sort((a, b) => {
    const dirDiff = Number(b.type === 'directory') - Number(a.type === 'directory')
    if (dirDiff !== 0) return dirDiff
    const factor = sortAsc ? 1 : -1
    if (sortKey === 'size') return (a.size - b.size) * factor
    if (sortKey === 'modifiedAt') return (new Date(a.modifiedAt).getTime() - new Date(b.modifiedAt).getTime()) * factor
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) * factor
  })

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((v) => !v)
    else {
      setSortKey(key)
      setSortAsc(true)
    }
  }

  const onRowDragStart = (e: React.DragEvent, entry: SftpEntry) => {
    e.dataTransfer.setData(REMOTE_DRAG_TYPE, JSON.stringify({ path: fullPath(dir, entry.name), name: entry.name }))
    e.dataTransfer.setData('text/plain', entry.name)
    e.dataTransfer.effectAllowed = 'copy'
  }

  if (entries.length === 0) {
    return (
      <div className='px-5 py-12 flex flex-col items-center gap-3 text-center'>
        <div
          className='w-12 h-12 rounded-2xl flex items-center justify-center'
          style={{ background: 'var(--color-primary-light)', color: 'var(--color-primary)' }}
        >
          <Folder size={20} />
        </div>
        <p className='text-sm font-bold' style={{ color: 'var(--color-text)' }}>
          Thư mục trống
        </p>
        <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
          Kéo thả file vào đây hoặc bấm nút Tải lên.
        </p>
      </div>
    )
  }

  const dirCount = entries.filter((e) => e.type === 'directory').length

  const sortBtn = (key: SortKey, label: string) => (
    <button
      onClick={() => toggleSort(key)}
      className='flex items-center gap-1 cursor-pointer hover:underline uppercase'
      title='Bấm để sắp xếp'
    >
      {label}
      {sortKey === key && (sortAsc ? <ArrowUp size={10} /> : <ArrowDown size={10} />)}
    </button>
  )

  return (
    // Horizontal scroll keeps every column readable when the panel is narrow.
    <div className='rounded-2xl overflow-x-auto' style={{ border: '1.5px solid var(--color-border)' }}>
      <div className='min-w-[43rem]'>
        <div
          className={`${grid} px-4 py-2.5 text-[11px] font-bold tracking-widest`}
          style={{ color: 'var(--color-muted)', background: 'var(--color-bg)' }}
        >
          {sortBtn('name', 'Tên')}
          {sortBtn('size', 'Kích thước')}
          {sortBtn('modifiedAt', 'Ngày sửa')}
          <span>Quyền</span>
          <span>Chủ sở hữu</span>
          <span className='text-right'>Thao tác</span>
        </div>

        {sorted.map((entry) => (
          <div
            key={entry.name}
            className={`${grid} px-4 py-2.5 text-xs hover:bg-(--color-bg) transition-colors`}
            style={{ borderTop: '1.5px solid var(--color-border)' }}
            draggable
            onDragStart={(e) => onRowDragStart(e, entry)}
            title='Kéo sang panel trái để tải về'
          >
            <span className='flex items-center gap-2 min-w-0'>
              {entry.type === 'directory' ? (
                <button
                  onClick={() => onOpenDir(entry)}
                  className='flex items-center gap-2 min-w-0 font-bold cursor-pointer hover:underline text-left'
                  style={{ color: 'var(--color-text)' }}
                >
                  <Folder size={14} className='shrink-0' style={{ color: 'var(--color-primary)' }} />
                  <span className='truncate'>{entry.name}</span>
                </button>
              ) : (
                <>
                  <File size={14} className='shrink-0' style={{ color: 'var(--color-muted)' }} />
                  <span className='truncate font-medium' style={{ color: 'var(--color-text)' }} title={entry.name}>
                    {entry.name}
                  </span>
                </>
              )}
            </span>

            <span className='text-right' style={{ color: 'var(--color-muted)' }}>
              {entry.type === 'directory' ? '—' : formatBytes(entry.size)}
            </span>
            <span className='whitespace-nowrap' style={{ color: 'var(--color-muted)' }}>
              {formatDateTime(entry.modifiedAt)}
            </span>
            <span
              className='font-mono text-[11px] truncate'
              style={{ color: 'var(--color-muted)' }}
              title={entry.permissions}
            >
              {entry.permissions || '—'}
            </span>
            <span className='truncate' style={{ color: 'var(--color-muted)' }} title={entry.owner}>
              {entry.owner || '—'}
            </span>

            <span className='flex items-center justify-end gap-1.5'>
              {entry.type === 'file' && isProbablyText(entry) && (
                <button onClick={() => onEdit(entry)} title='Xem / sửa' className={actionBtn} style={actionStyle}>
                  <FileText size={13} />
                </button>
              )}
              {entry.type === 'file' && (
                <button onClick={() => onDownload(entry)} title='Tải xuống' className={actionBtn} style={actionStyle}>
                  <Download size={13} />
                </button>
              )}
              <button onClick={() => onRename(entry)} title='Đổi tên' className={actionBtn} style={actionStyle}>
                <Pencil size={13} />
              </button>
              <button onClick={() => onDelete(entry)} title='Xoá' className={actionBtn} style={actionStyle}>
                <Trash2 size={13} style={{ color: 'var(--color-down)' }} />
              </button>
            </span>
          </div>
        ))}

        {/* WinSCP-style status line */}
        <div
          className='px-4 py-2 text-[11px] font-semibold'
          style={{ borderTop: '1.5px solid var(--color-border)', color: 'var(--color-muted)' }}
        >
          {dirCount} thư mục, {entries.length - dirCount} file
        </div>
      </div>
    </div>
  )
}
