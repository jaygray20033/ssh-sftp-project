import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  ArrowUp,
  ChevronRight,
  Download,
  File,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Home,
  Link2,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload
} from 'lucide-react'
import { useHosts } from '@pages/hosts/hooks'
import { TrustHostModal } from '@pages/hosts/components/TrustHostModal'
import type { SftpEntry } from '@lib/types'
import { useSftp } from './hooks'
import { CreateFolderModal } from './components/CreateFolderModal'
import { RenameModal } from './components/RenameModal'
import { DeleteEntryModal } from './components/DeleteEntryModal'
import { TextEditorModal } from './components/TextEditorModal'

const MAX_TEXT_EDIT_BYTES = 1024 * 1024 // 1 MB

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const val = bytes / Math.pow(1024, idx)
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`
}

function formatDate(ms: number): string {
  if (!ms) return '—'
  return new Date(ms).toLocaleString('vi-VN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

export default function FilesPage() {
  const { hostId } = useParams<{ hostId: string }>()
  const navigate = useNavigate()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  const { testHostConnection, testingHostId } = useHosts()
  const sftp = useSftp(hostId)
  const resetForHost = sftp.resetForHost

  useEffect(() => {
    resetForHost()
  }, [hostId, resetForHost])

  if (!hostId) {
    return (
      <div className='space-y-6'>
        <div>
          <h1 className='text-2xl font-extrabold' style={{ color: 'var(--color-text)' }}>
            Quản lý tệp SFTP
          </h1>
          <p className='text-sm mt-0.5 font-medium' style={{ color: 'var(--color-muted)' }}>
            Chọn một máy chủ SSH để duyệt và truyền tệp qua SFTP
          </p>
        </div>

        {sftp.isLoadingHosts ? (
          <div className='py-20 flex items-center justify-center gap-2'>
            <Loader2 size={18} className='animate-spin' />
            <span className='text-sm font-medium' style={{ color: 'var(--color-muted)' }}>
              Đang tải danh sách máy chủ...
            </span>
          </div>
        ) : sftp.hosts.length === 0 ? (
          <div
            className='rounded-3xl p-8 flex flex-col items-center justify-center gap-4 min-h-64 text-center'
            style={{
              background: 'var(--color-surface)',
              border: '2px solid var(--color-border)',
              boxShadow: 'var(--clay-shadow-md)'
            }}
          >
            <div
              className='w-14 h-14 rounded-2xl flex items-center justify-center'
              style={{ background: 'var(--color-primary-light)', color: 'var(--color-primary)' }}
            >
              <Server size={22} />
            </div>
            <div>
              <p className='text-base font-extrabold' style={{ color: 'var(--color-text)' }}>
                Chưa có máy chủ nào
              </p>
              <p className='text-xs mt-1' style={{ color: 'var(--color-muted)' }}>
                Hãy thêm máy chủ SSH ở trang Hosts trước khi dùng SFTP.
              </p>
            </div>
            <button
              type='button'
              onClick={() => navigate('/hosts')}
              className='px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer btn-primary'
              style={{ background: 'var(--cta)', boxShadow: 'var(--clay-shadow-btn)' }}
            >
              Đi tới trang Hosts
            </button>
          </div>
        ) : (
          <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
            {sftp.hosts.map((h) => (
              <div
                key={h.id}
                onClick={() => navigate(`/files/${h.id}`)}
                className='rounded-2xl p-5 flex items-center justify-between gap-4 cursor-pointer transition-all hover:opacity-90'
                style={{
                  background: 'var(--color-surface)',
                  border: '1.5px solid var(--color-border)',
                  boxShadow: 'var(--clay-shadow-sm)'
                }}
              >
                <div className='flex items-center gap-3 min-w-0'>
                  <div
                    className='w-10 h-10 rounded-xl flex items-center justify-center shrink-0'
                    style={{ background: 'var(--color-primary-light)', color: 'var(--color-primary)' }}
                  >
                    <FolderOpen size={18} />
                  </div>
                  <div className='min-w-0'>
                    <p className='font-bold text-sm truncate' style={{ color: 'var(--color-text)' }}>
                      {h.name}
                    </p>
                    <p className='text-xs font-mono truncate' style={{ color: 'var(--color-muted)' }}>
                      {h.username}@{h.hostname}:{h.port}
                    </p>
                  </div>
                </div>
                <span
                  className='px-3 py-1.5 rounded-xl text-xs font-bold text-white shrink-0'
                  style={{ background: 'var(--cta)' }}
                >
                  Mở SFTP
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    )
  }

  const segments = sftp.cwd.split('/').filter(Boolean)

  const navigateUp = () => {
    if (sftp.cwd === '/' || !sftp.cwd) return
    const parent = sftp.cwd.substring(0, sftp.cwd.lastIndexOf('/')) || '/'
    sftp.setCurrentPath(parent)
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files ? Array.from(e.target.files) : []
    if (selected.length > 0) {
      sftp.uploadFiles(selected)
    }
    e.target.value = ''
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    const dropped = Array.from(e.dataTransfer.files)
    if (dropped.length > 0) {
      sftp.uploadFiles(dropped)
    }
  }

  const handleEntryOpen = (entry: SftpEntry) => {
    if (entry.type === 'directory') {
      sftp.setCurrentPath(entry.path)
      return
    }
    if (entry.type === 'file' && entry.size <= MAX_TEXT_EDIT_BYTES) {
      sftp.openTextEditorModal(entry)
    }
  }

  return (
    <>
      <div
        className='space-y-5'
        onDragOver={(e) => {
          e.preventDefault()
          if (!isDragging) setIsDragging(true)
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setIsDragging(false)
        }}
        onDrop={handleDrop}
      >
        {/* Header & Host Switcher */}
        <div className='flex flex-col sm:flex-row sm:items-center justify-between gap-4'>
          <div>
            <div className='flex items-center gap-2.5 flex-wrap'>
              <h1 className='text-2xl font-extrabold' style={{ color: 'var(--color-text)' }}>
                Trình quản lý tệp SFTP
              </h1>
              {sftp.hosts.length > 0 && (
                <select
                  value={hostId}
                  onChange={(e) => navigate(`/files/${e.target.value}`)}
                  className='px-3 py-1.5 rounded-xl text-xs font-bold outline-none cursor-pointer'
                  style={{
                    background: 'var(--color-surface)',
                    border: '1.5px solid var(--color-border)',
                    color: 'var(--color-text)'
                  }}
                >
                  {sftp.hosts.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} ({h.username}@{h.hostname}:{h.port})
                    </option>
                  ))}
                </select>
              )}
            </div>
            {sftp.host && (
              <p className='text-xs font-mono mt-1' style={{ color: 'var(--color-muted)' }}>
                {sftp.host.username}@{sftp.host.hostname}:{sftp.host.port}
              </p>
            )}
          </div>

          <div className='flex items-center gap-2 flex-wrap'>
            <input ref={fileInputRef} type='file' multiple className='hidden' onChange={handleFileChange} />
            <button
              type='button'
              onClick={() => fileInputRef.current?.click()}
              disabled={sftp.isUploading || sftp.isUnverifiedHostKey}
              className='flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white cursor-pointer btn-primary disabled:opacity-50'
              style={{ background: 'var(--cta)', boxShadow: 'var(--clay-shadow-btn)' }}
            >
              {sftp.isUploading ? <Loader2 size={14} className='animate-spin' /> : <Upload size={14} />}
              Tải tệp lên
            </button>
            <button
              type='button'
              onClick={sftp.openMkdirModal}
              disabled={sftp.isUnverifiedHostKey}
              className='flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50'
              style={{
                background: 'var(--color-surface)',
                border: '1.5px solid var(--color-border)',
                color: 'var(--color-text)'
              }}
            >
              <FolderPlus size={14} />
              Tạo thư mục
            </button>
            <button
              type='button'
              onClick={() => sftp.refetch()}
              disabled={sftp.isFetching}
              title='Làm mới'
              className='w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer'
              style={{ background: 'var(--color-surface)', border: '1.5px solid var(--color-border)' }}
            >
              <RefreshCw size={15} className={sftp.isFetching ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* Upload progress bar */}
        {sftp.uploadProgress !== null && (
          <div
            className='rounded-2xl p-4 space-y-2'
            style={{ background: 'var(--color-surface)', border: '1.5px solid var(--color-border)' }}
          >
            <div className='flex items-center justify-between text-xs font-bold'>
              <span style={{ color: 'var(--color-text)' }}>Đang tải tệp lên máy chủ SFTP...</span>
              <span style={{ color: 'var(--color-primary)' }}>{sftp.uploadProgress}%</span>
            </div>
            <div className='w-full h-2 rounded-full overflow-hidden' style={{ background: 'var(--color-bg)' }}>
              <div
                className='h-full transition-all duration-200'
                style={{ width: `${sftp.uploadProgress}%`, background: 'var(--cta)' }}
              />
            </div>
          </div>
        )}

        {/* Breadcrumb & Search bar */}
        <div
          className='rounded-2xl p-3 flex flex-col md:flex-row md:items-center justify-between gap-3'
          style={{ background: 'var(--color-surface)', border: '1.5px solid var(--color-border)' }}
        >
          <div className='flex items-center gap-1.5 flex-wrap min-w-0'>
            <button
              type='button'
              onClick={() => sftp.setCurrentPath('')}
              title='Thư mục Home (~)'
              className='px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer'
              style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
            >
              <Home size={13} /> ~
            </button>
            <button
              type='button'
              onClick={navigateUp}
              disabled={sftp.cwd === '/'}
              title='Lên thư mục cha'
              className='px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40'
              style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
            >
              <ArrowUp size={13} /> ..
            </button>
            <button
              type='button'
              onClick={() => sftp.setCurrentPath('/')}
              className='px-2 py-1 rounded-lg text-xs font-mono font-bold cursor-pointer hover:underline'
              style={{ color: sftp.cwd === '/' ? 'var(--color-primary)' : 'var(--color-text)' }}
            >
              /
            </button>
            {segments.map((seg, idx) => {
              const targetPath = '/' + segments.slice(0, idx + 1).join('/')
              const isLast = idx === segments.length - 1
              return (
                <div key={targetPath} className='flex items-center gap-1'>
                  <ChevronRight size={13} style={{ color: 'var(--color-muted)' }} />
                  <button
                    type='button'
                    onClick={() => sftp.setCurrentPath(targetPath)}
                    className='px-2 py-1 rounded-lg text-xs font-mono font-bold cursor-pointer hover:underline truncate max-w-44'
                    style={{ color: isLast ? 'var(--color-primary)' : 'var(--color-text)' }}
                  >
                    {seg}
                  </button>
                </div>
              )
            })}
          </div>

          <div className='relative w-full md:w-64 shrink-0'>
            <Search
              size={14}
              className='absolute left-3 top-1/2 -translate-y-1/2'
              style={{ color: 'var(--color-muted)' }}
            />
            <input
              value={sftp.searchQuery}
              onChange={(e) => sftp.setSearchQuery(e.target.value)}
              placeholder='Lọc tệp trong thư mục...'
              className='w-full pl-8 pr-3 py-1.5 rounded-xl text-xs font-medium outline-none'
              style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
            />
          </div>
        </div>

        {/* Unverified Host Key Warning */}
        {sftp.isUnverifiedHostKey && (
          <div
            className='rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4'
            style={{
              background: 'var(--color-surface)',
              border: '2px solid var(--color-down)',
              boxShadow: 'var(--clay-shadow-md)'
            }}
          >
            <div className='flex items-start gap-3.5'>
              <div
                className='w-11 h-11 rounded-2xl flex items-center justify-center shrink-0'
                style={{ background: 'rgba(239,68,68,0.12)', color: 'var(--color-down)' }}
              >
                <ShieldAlert size={22} />
              </div>
              <div>
                <h2 className='text-sm font-extrabold' style={{ color: 'var(--color-text)' }}>
                  Máy chủ chưa được xác thực Host Key (HOST_KEY_UNVERIFIED)
                </h2>
                <p className='text-xs mt-1 leading-relaxed' style={{ color: 'var(--color-muted)' }}>
                  Vì lý do bảo mật, SFTP từ chối kết nối tới máy chủ chưa xác minh SHA256 fingerprint. Hãy bấm{' '}
                  <strong>Kiểm tra host trước</strong> để xem và tin tưởng fingerprint của máy chủ này.
                </p>
              </div>
            </div>
            {sftp.host && (
              <button
                type='button'
                onClick={() => testHostConnection(sftp.host!)}
                disabled={testingHostId === sftp.host.id}
                className='flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer shrink-0 btn-primary'
                style={{ background: 'var(--cta)', boxShadow: 'var(--clay-shadow-btn)' }}
              >
                {testingHostId === sftp.host.id ? (
                  <Loader2 size={15} className='animate-spin' />
                ) : (
                  <ShieldCheck size={15} />
                )}
                Kiểm tra host trước
              </button>
            )}
          </div>
        )}

        {/* Main File Table / Dropzone */}
        {!sftp.isUnverifiedHostKey && (
          <div
            className='rounded-3xl overflow-hidden transition-all'
            style={{
              background: 'var(--color-surface)',
              border: isDragging ? '2px dashed var(--color-primary)' : '2px solid var(--color-border)',
              boxShadow: 'var(--clay-shadow-md)'
            }}
          >
            {isDragging && (
              <div
                className='px-6 py-4 text-center text-xs font-bold'
                style={{ background: 'var(--color-primary-light)', color: 'var(--color-primary)' }}
              >
                Thả tệp vào đây để tải lên thư mục {sftp.cwd}
              </div>
            )}

            {sftp.isLoading ? (
              <div className='py-24 flex items-center justify-center gap-2'>
                <Loader2 size={18} className='animate-spin' />
                <span className='text-sm font-medium' style={{ color: 'var(--color-muted)' }}>
                  Đang kết nối SFTP và đọc danh sách thư mục...
                </span>
              </div>
            ) : sftp.error ? (
              <div className='py-20 px-6 text-center space-y-3'>
                <p className='text-sm font-bold' style={{ color: 'var(--color-down)' }}>
                  {sftp.error instanceof Error ? sftp.error.message : 'Không thể đọc thư mục từ xa'}
                </p>
                <button
                  type='button'
                  onClick={() => sftp.refetch()}
                  className='px-4 py-2 rounded-xl text-xs font-bold cursor-pointer'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                >
                  Thử lại
                </button>
              </div>
            ) : sftp.entries.length === 0 ? (
              <div className='py-20 px-6 text-center space-y-2'>
                <p className='text-sm font-extrabold' style={{ color: 'var(--color-text)' }}>
                  {sftp.searchQuery ? 'Không tìm thấy tệp/thư mục phù hợp' : 'Thư mục trống'}
                </p>
                <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
                  Kéo-thả tệp vào khung này hoặc nhấn &ldquo;Tải tệp lên&rdquo; để thêm tệp mới.
                </p>
              </div>
            ) : (
              <div className='overflow-x-auto'>
                <table className='w-full text-left border-collapse'>
                  <thead>
                    <tr
                      className='text-xs font-extrabold uppercase tracking-wider'
                      style={{
                        background: 'var(--color-bg)',
                        color: 'var(--color-muted)',
                        borderBottom: '1.5px solid var(--color-border)'
                      }}
                    >
                      <th className='py-3 px-4'>Tên</th>
                      <th className='py-3 px-4 w-28'>Kích thước</th>
                      <th className='py-3 px-4 w-44'>Ngày sửa</th>
                      <th className='py-3 px-4 w-32'>Quyền</th>
                      <th className='py-3 px-4 w-36 text-right'>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className='divide-y' style={{ borderColor: 'var(--color-border)' }}>
                    {sftp.entries.map((entry) => {
                      const isDir = entry.type === 'directory'
                      const isSymlink = entry.type === 'symlink'
                      const canEditText = entry.type === 'file' && entry.size <= MAX_TEXT_EDIT_BYTES
                      const isDownloading = sftp.downloadingPath === entry.path

                      return (
                        <tr
                          key={entry.path}
                          onDoubleClick={() => handleEntryOpen(entry)}
                          className='text-sm transition-colors hover:bg-black/5 cursor-pointer'
                        >
                          <td className='py-3 px-4'>
                            <div className='flex items-center gap-2.5 min-w-0'>
                              {isDir ? (
                                <Folder size={17} className='shrink-0' style={{ color: 'var(--color-primary)' }} />
                              ) : isSymlink ? (
                                <Link2 size={17} className='shrink-0' style={{ color: 'var(--color-muted)' }} />
                              ) : (
                                <File size={17} className='shrink-0' style={{ color: 'var(--color-muted)' }} />
                              )}
                              <button
                                type='button'
                                onClick={() => handleEntryOpen(entry)}
                                className='font-semibold truncate text-left cursor-pointer hover:underline'
                                style={{ color: 'var(--color-text)' }}
                              >
                                {entry.name}
                              </button>
                            </div>
                          </td>
                          <td className='py-3 px-4 text-xs font-mono' style={{ color: 'var(--color-muted)' }}>
                            {isDir ? '—' : formatBytes(entry.size)}
                          </td>
                          <td className='py-3 px-4 text-xs' style={{ color: 'var(--color-muted)' }}>
                            {formatDate(entry.mtime)}
                          </td>
                          <td className='py-3 px-4 text-xs font-mono' style={{ color: 'var(--color-muted)' }}>
                            {entry.permissions}
                          </td>
                          <td className='py-3 px-4'>
                            <div className='flex items-center justify-end gap-1.5'>
                              {canEditText && (
                                <button
                                  type='button'
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    sftp.openTextEditorModal(entry)
                                  }}
                                  title='Xem / Sửa văn bản'
                                  className='w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer'
                                  style={{
                                    background: 'var(--color-bg)',
                                    border: '1px solid var(--color-border)'
                                  }}
                                >
                                  <FileText size={14} />
                                </button>
                              )}
                              {!isDir && (
                                <button
                                  type='button'
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    sftp.downloadEntry(entry)
                                  }}
                                  disabled={isDownloading}
                                  title='Tải xuống'
                                  className='w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer disabled:opacity-50'
                                  style={{
                                    background: 'var(--color-bg)',
                                    border: '1px solid var(--color-border)'
                                  }}
                                >
                                  {isDownloading ? (
                                    <Loader2 size={14} className='animate-spin' />
                                  ) : (
                                    <Download size={14} />
                                  )}
                                </button>
                              )}
                              <button
                                type='button'
                                onClick={(e) => {
                                  e.stopPropagation()
                                  sftp.openRenameModal(entry)
                                }}
                                title='Đổi tên'
                                className='w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer'
                                style={{
                                  background: 'var(--color-bg)',
                                  border: '1px solid var(--color-border)'
                                }}
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type='button'
                                onClick={(e) => {
                                  e.stopPropagation()
                                  sftp.openDeleteModal(entry)
                                }}
                                title='Xoá'
                                className='w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer'
                                style={{
                                  background: 'var(--color-bg)',
                                  border: '1px solid var(--color-border)',
                                  color: 'var(--color-down)'
                                }}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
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
      </div>

      <CreateFolderModal
        open={sftp.showMkdirModal}
        cwd={sftp.cwd}
        isCreating={sftp.isCreatingDir}
        onClose={sftp.closeMkdirModal}
        onSubmit={sftp.createFolder}
      />
      <RenameModal
        entry={sftp.renamingEntry}
        isRenaming={sftp.isRenaming}
        onClose={sftp.closeRenameModal}
        onSubmit={sftp.renameEntry}
      />
      <DeleteEntryModal
        entry={sftp.deletingEntry}
        isDeleting={sftp.isDeleting}
        onClose={sftp.closeDeleteModal}
        onConfirm={sftp.confirmDeleteEntry}
      />
      <TextEditorModal
        hostId={hostId}
        entry={sftp.editingTextEntry}
        onClose={sftp.closeTextEditorModal}
        onSaved={() => sftp.refetch()}
      />
      <TrustHostModal />
    </>
  )
}
