import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronUp, File, Folder, HardDrive, Loader2, RefreshCw, Star, Upload, X } from 'lucide-react'
import { toast } from 'sonner'
import { formatBytes } from '@lib/format'
import { REMOTE_DRAG_TYPE, type RemoteDragPayload } from '../utils'

// ── Minimal File System Access API typings (Chromium/Edge only feature). ──
export interface LocalFileHandle {
  kind: 'file'
  name: string
  getFile(): Promise<File>
  createWritable(): Promise<{ write(data: BlobPart): Promise<void>; close(): Promise<void> }>
}

export interface LocalDirHandle {
  kind: 'directory'
  name: string
  values(): AsyncIterable<LocalFileHandle | LocalDirHandle>
  getFileHandle(name: string, options?: { create?: boolean }): Promise<LocalFileHandle>
  // Stored handles need permission re-checked after a page reload.
  queryPermission?(options?: { mode?: 'read' | 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>
  requestPermission?(options?: { mode?: 'read' | 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>
}

type Picker = (options?: { mode?: 'read' | 'readwrite' }) => Promise<LocalDirHandle>

// ── IndexedDB: remember picked drives/folders so they survive page reloads. ──
type SavedRoot = { id: string; name: string; handle: LocalDirHandle }

const openFsDb = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open('shelldeck-fs', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('dir-roots', { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })

const wrapReq = <T,>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })

const listSavedRoots = async (): Promise<SavedRoot[]> => {
  const db = await openFsDb()
  try {
    return await wrapReq(db.transaction('dir-roots').objectStore('dir-roots').getAll() as IDBRequest<SavedRoot[]>)
  } finally {
    db.close()
  }
}

const saveSavedRoot = async (root: SavedRoot): Promise<void> => {
  const db = await openFsDb()
  try {
    await wrapReq(db.transaction('dir-roots', 'readwrite').objectStore('dir-roots').put(root))
  } finally {
    db.close()
  }
}

const deleteSavedRoot = async (id: string): Promise<void> => {
  const db = await openFsDb()
  try {
    await wrapReq(db.transaction('dir-roots', 'readwrite').objectStore('dir-roots').delete(id))
  } finally {
    db.close()
  }
}

// ────────────────────────────────────────────────────────────────────────────

type LocalRow = { name: string; kind: 'file' | 'directory'; size: number | null; modifiedAt: number | null }

interface LocalPanelProps {
  // Files picked here go through the same upload queue as drag & drop.
  onUploadFiles: (files: File[]) => void
  // Current local dir, so remote downloads can be written straight into it.
  onLocalDirChange?: (dir: LocalDirHandle | null) => void
  // Bump this number after writing a file into the local dir to refresh the list.
  refreshSignal?: number
  // Called when a remote file row is dragged onto this panel: download it.
  onDownloadDropped?: (path: string, name: string) => void
}

// Left panel (WinSCP style): browse a local folder, drag & drop or tick files,
// then send everything with one "Tải lên VPS" button.
export function LocalPanel({ onUploadFiles, onLocalDirChange, refreshSignal = 0, onDownloadDropped }: LocalPanelProps) {
  const supported = typeof window !== 'undefined' && 'showDirectoryPicker' in window
  const [stack, setStack] = useState<LocalDirHandle[]>([]) // [picked root, ..., current]
  const [names, setNames] = useState<string[]>([])
  const [rows, setRows] = useState<LocalRow[]>([])
  const [picked, setPicked] = useState<string[]>([])
  const [dropped, setDropped] = useState<File[]>([]) // files dragged in from Explorer
  const [roots, setRoots] = useState<SavedRoot[]>([]) // quick access, saved in IndexedDB
  const [loading, setLoading] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Name -> handle of the last listing, so rows can be opened without re-walking.
  const handlesRef = useRef(new Map<string, LocalFileHandle | LocalDirHandle>())
  // Name -> File of the last listing, so file rows can be dragged as real files.
  const filesRef = useRef(new Map<string, File>())

  const current = stack[stack.length - 1] ?? null
  const totalPicked = picked.length + dropped.length

  useEffect(() => {
    listSavedRoots()
      .then(setRoots)
      .catch(() => {}) // Storage unavailable: quick access just stays hidden.
  }, [])

  const readEntries = useCallback(async (dir: LocalDirHandle) => {
    setLoading(true)
    setError(null)
    try {
      const list: (LocalFileHandle | LocalDirHandle)[] = []
      for await (const entry of dir.values()) list.push(entry)

      handlesRef.current = new Map(list.map((entry) => [entry.name, entry]))
      const files = new Map<string, File>()
      // File rows carry size + date from the real File object.
      const withMeta = await Promise.all(
        list.map(async (entry): Promise<LocalRow> => {
          if (entry.kind !== 'file') return { name: entry.name, kind: 'directory', size: null, modifiedAt: null }
          try {
            const file = await (entry as LocalFileHandle).getFile()
            files.set(entry.name, file)
            return { name: entry.name, kind: 'file', size: file.size, modifiedAt: file.lastModified }
          } catch {
            return { name: entry.name, kind: 'file', size: null, modifiedAt: null }
          }
        })
      )
      filesRef.current = files
      // Directories first, then alphabetical — same as WinSCP.
      withMeta.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'directory' ? -1 : 1))
      setRows(withMeta)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không đọc được thư mục')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (current) void readEntries(current)
  }, [current, refreshSignal, readEntries])

  const openDirHandle = (handle: LocalDirHandle) => {
    setStack((s) => [...s, handle])
    setNames((n) => [...n, handle.name])
    setPicked([])
    onLocalDirChange?.(handle)
  }

  const pickDirectory = async () => {
    const picker = (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker
    if (!picker) return
    try {
      // readwrite so downloads can also be saved into this folder.
      const handle = await picker({ mode: 'readwrite' })
      openDirHandle(handle)
      // Remember it for next time (id = name dedupes re-picks of the same drive).
      try {
        await saveSavedRoot({ id: handle.name, name: handle.name, handle })
        setRoots(await listSavedRoots())
      } catch {
        // Persistence is optional; browsing still works.
      }
    } catch {
      // User cancelled the picker — nothing to do.
    }
  }

  // Re-open a remembered drive/folder; Chromium asks for permission again.
  const openSavedRoot = async (root: SavedRoot) => {
    const handle = root.handle
    let granted = true
    if (handle.queryPermission) granted = (await handle.queryPermission({ mode: 'readwrite' })) === 'granted'
    if (!granted && handle.requestPermission) {
      granted = (await handle.requestPermission({ mode: 'readwrite' })) === 'granted'
    }
    if (!granted) {
      toast.error('Cần cho phép lại quyền truy cập cho thư mục này')
      return
    }
    setStack([handle])
    setNames([handle.name])
    setPicked([])
    onLocalDirChange?.(handle)
  }

  const forgetRoot = async (root: SavedRoot) => {
    try {
      await deleteSavedRoot(root.id)
      setRoots(await listSavedRoots())
    } catch {
      // Ignore storage failures.
    }
  }

  const goUp = () => {
    if (stack.length <= 1) return
    const next = stack.slice(0, -1)
    setStack(next)
    setNames(names.slice(0, -1))
    setPicked([])
    onLocalDirChange?.(next[next.length - 1])
  }

  const openRow = (row: LocalRow) => {
    const handle = handlesRef.current.get(row.name)
    if (!handle || handle.kind !== 'directory') return
    openDirHandle(handle)
  }

  const togglePicked = (name: string) => {
    setPicked((p) => (p.includes(name) ? p.filter((n) => n !== name) : [...p, name]))
  }

  // Checked rows + dropped files all go up in one click.
  const sendAll = async () => {
    const files: File[] = [...dropped]
    if (current) {
      for (const name of picked) {
        try {
          files.push(await (await current.getFileHandle(name)).getFile())
        } catch {
          // Skip entries that disappeared since listing.
        }
      }
    }
    if (files.length > 0) {
      onUploadFiles(files)
      setPicked([])
      setDropped([])
    }
  }

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    // A row dragged from the remote table means "download this file here".
    const remote = e.dataTransfer.getData(REMOTE_DRAG_TYPE)
    if (remote) {
      try {
        const payload = JSON.parse(remote) as RemoteDragPayload & { local?: boolean }
        // Local rows also use this marker; only remote rows have a path.
        if (onDownloadDropped && payload.path) {
          onDownloadDropped(payload.path, payload.name)
          return
        }
      } catch {
        // Malformed payload: fall through to OS files below.
      }
      return
    }
    const files = Array.from(e.dataTransfer.files)
    if (files.length > 0) setDropped((d) => [...d, ...files])
  }

  const button =
    'flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
  const btnStyle = {
    background: 'var(--color-bg)',
    border: '1.5px solid var(--color-border)',
    color: 'var(--color-text)'
  }

  return (
    <div
      className='rounded-3xl p-4 sm:p-5 flex flex-col gap-3 transition-colors'
      style={{
        background: 'var(--color-surface)',
        border: `2px solid ${dragOver ? 'var(--color-primary)' : 'var(--color-border)'}`,
        boxShadow: 'var(--clay-shadow-md)'
      }}
      onDragOver={(e) => {
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
    >
      <div className='flex items-center gap-2 flex-wrap'>
        <HardDrive size={16} style={{ color: 'var(--color-primary)' }} />
        <p className='text-sm font-extrabold' style={{ color: 'var(--color-text)' }}>
          Máy của tôi
        </p>
        <span className='flex-1' />
        {supported && (
          <button onClick={pickDirectory} className={button} style={btnStyle}>
            <Folder size={14} />
            {current ? 'Đổi thư mục' : 'Chọn thư mục'}
          </button>
        )}
      </div>

      {!supported ? (
        <div className='flex flex-col gap-3'>
          <p className='text-xs font-medium' style={{ color: 'var(--color-muted)' }}>
            Trình duyệt này chưa hỗ trợ duyệt thư mục máy (cần Chrome hoặc Edge). Bạn vẫn có thể kéo thả file vào đây
            hoặc bấm nút bên dưới để tải lên, và tải file từ VPS về qua thư mục tải xuống mặc định.
          </p>
          <label
            className='flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-white cursor-pointer'
            style={{ background: 'var(--cta)', border: '1.5px solid var(--text)', boxShadow: '2px 2px 0 var(--text)' }}
          >
            <Upload size={14} />
            Chọn file để tải lên VPS
            <input
              type='file'
              multiple
              className='hidden'
              onChange={(e) => {
                const files = Array.from(e.target.files ?? [])
                if (files.length > 0) setDropped((d) => [...d, ...files])
                e.target.value = ''
              }}
            />
          </label>
        </div>
      ) : !current ? (
        <div className='flex flex-col items-center gap-2 py-10 text-center'>
          <HardDrive size={26} style={{ color: 'var(--color-muted)' }} />
          <p className='text-sm font-semibold' style={{ color: 'var(--color-text)' }}>
            Chưa chọn thư mục
          </p>
          <p className='text-xs max-w-64' style={{ color: 'var(--color-muted)' }}>
            Chọn một thư mục/ổ trên máy để duyệt, hoặc kéo thả file ngay vào panel này rồi bấm “Tải lên VPS”.
          </p>
          <button
            onClick={pickDirectory}
            className='flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-white cursor-pointer'
            style={{ background: 'var(--cta)', border: '1.5px solid var(--text)', boxShadow: '2px 2px 0 var(--text)' }}
          >
            <Folder size={14} />
            Chọn thư mục
          </button>
        </div>
      ) : (
        <>
          <div className='flex items-center gap-2 flex-wrap min-w-0'>
            <span
              className='text-xs font-mono truncate flex-1 min-w-0'
              style={{ color: 'var(--color-muted)' }}
              title={names.join(' / ')}
            >
              {names.length > 1 ? `${names[0]}/…/${names[names.length - 1]}` : names[0]}
            </span>
            <button
              onClick={goUp}
              disabled={stack.length <= 1}
              title='Lên thư mục cha'
              className='w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
              style={btnStyle}
            >
              <ChevronUp size={15} />
            </button>
            <button
              onClick={() => void readEntries(current)}
              title='Làm mới'
              className='w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer'
              style={btnStyle}
            >
              <RefreshCw size={14} />
            </button>
          </div>

          {loading ? (
            <div className='flex items-center justify-center gap-2 py-10'>
              <Loader2 size={15} className='animate-spin' />
              <span className='text-sm font-medium' style={{ color: 'var(--color-muted)' }}>
                Đang đọc thư mục...
              </span>
            </div>
          ) : error ? (
            <p className='text-sm py-6 text-center font-medium' style={{ color: 'var(--color-down)' }}>
              {error}
            </p>
          ) : rows.length === 0 ? (
            <p className='text-sm py-6 text-center' style={{ color: 'var(--color-muted)' }}>
              Thư mục trống
            </p>
          ) : (
            <div className='flex flex-col divide-y' style={{ borderColor: 'var(--color-border)' }}>
              {rows.map((row) => {
                const isPicked = picked.includes(row.name)
                return (
                  <div
                    key={row.name}
                    className='flex items-center gap-2 py-2 px-1 min-w-0 hover:bg-(--color-bg) transition-colors'
                    onDoubleClick={() => row.kind === 'directory' && openRow(row)}
                    // Local file rows drag as real files: dropping them on the
                    // remote panel uploads via the existing files handler.
                    draggable={row.kind === 'file'}
                    onDragStart={(e) => {
                      const file = filesRef.current.get(row.name)
                      if (!file) return
                      e.dataTransfer.items.add(file)
                      e.dataTransfer.setData(REMOTE_DRAG_TYPE, JSON.stringify({ local: true, name: row.name }))
                      e.dataTransfer.effectAllowed = 'copy'
                    }}
                    title={row.kind === 'file' ? 'Kéo sang panel phải để tải lên VPS' : undefined}
                  >
                    {row.kind === 'file' ? (
                      <input
                        type='checkbox'
                        checked={isPicked}
                        onChange={() => togglePicked(row.name)}
                        className='shrink-0 cursor-pointer'
                        aria-label={`Chọn ${row.name}`}
                      />
                    ) : (
                      <span className='w-4 shrink-0' />
                    )}
                    {row.kind === 'directory' ? (
                      <button
                        onClick={() => openRow(row)}
                        className='flex items-center gap-2 flex-1 min-w-0 text-left cursor-pointer hover:underline'
                        style={{ color: 'var(--color-text)' }}
                      >
                        <Folder size={15} className='shrink-0' style={{ color: 'var(--color-primary)' }} />
                        <span className='text-sm font-semibold truncate'>{row.name}</span>
                      </button>
                    ) : (
                      <span className='flex items-center gap-2 flex-1 min-w-0' style={{ color: 'var(--color-text)' }}>
                        <File size={15} className='shrink-0' style={{ color: 'var(--color-muted)' }} />
                        <span className='text-sm truncate'>{row.name}</span>
                      </span>
                    )}
                    <span className='text-[11px] shrink-0 w-16 text-right' style={{ color: 'var(--color-muted)' }}>
                      {row.size !== null ? formatBytes(row.size) : '—'}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
          <p className='text-[11px]' style={{ color: 'var(--color-muted)' }}>
            Nhấp đúp mở thư mục • tích chọn hoặc kéo thả file rồi bấm “Tải lên VPS”
          </p>
        </>
      )}

      {dropped.length > 0 && (
        <div className='flex flex-col gap-1.5'>
          <p className='text-[10px] font-bold uppercase tracking-widest' style={{ color: 'var(--color-muted)' }}>
            Đã kéo thả ({dropped.length})
          </p>
          <div className='flex flex-wrap gap-1'>
            {dropped.map((file, index) => (
              <span
                key={`${file.name}-${index}`}
                className='flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-semibold'
                style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
              >
                <File size={11} style={{ color: 'var(--color-muted)' }} />
                <span className='max-w-40 truncate'>{file.name}</span>
                <span style={{ color: 'var(--color-muted)' }}>{formatBytes(file.size)}</span>
                <button
                  onClick={() => setDropped((d) => d.filter((_, i) => i !== index))}
                  className='cursor-pointer hover:opacity-70'
                  aria-label={`Bỏ ${file.name}`}
                >
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Works in every state: dropped files need no local dir, ticks do. */}
      {totalPicked > 0 && (
        <button
          onClick={() => void sendAll()}
          className='flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer'
          style={{ background: 'var(--cta)', border: '1.5px solid var(--text)', boxShadow: '2px 2px 0 var(--text)' }}
        >
          <Upload size={14} />
          Tải lên VPS ({totalPicked})
        </button>
      )}

      {supported && roots.length > 0 && (
        <div className='flex flex-wrap items-center gap-1.5'>
          <span
            className='flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest'
            style={{ color: 'var(--color-muted)' }}
          >
            <Star size={10} />Ổ đã lưu
          </span>
          {roots.map((root) => (
            <span
              key={root.id}
              className='flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold'
              style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
            >
              <button
                onClick={() => void openSavedRoot(root)}
                className='cursor-pointer hover:underline max-w-36 truncate'
              >
                {root.name}
              </button>
              <button
                onClick={() => void forgetRoot(root)}
                className='cursor-pointer hover:opacity-70'
                aria-label={`Bỏ nhớ ${root.name}`}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      {supported && (
        <p className='text-[11px]' style={{ color: 'var(--color-muted)' }}>
          Web chỉ đọc được đúng thư mục/ổ bạn đã chọn — ổ nào không chọn (vd C:) thì không bao giờ bị truy cập.
        </p>
      )}
    </div>
  )
}
