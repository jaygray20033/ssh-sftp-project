import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  CheckCircle2,
  FolderSearch,
  FolderUp,
  GitBranch,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
  Zap
} from 'lucide-react'
import { toast } from 'sonner'
import { ApiError, workflowsService } from '@lib/api'
import type { CreateWorkflowRequest, Host, WorkflowSourceType } from '@lib/types'
import { packFolderFilesToZip } from '../zip-folder'

interface WorkflowCreateModalProps {
  hosts: Host[]
  onClose: () => void
  onCreated: (workflowId: string, runId?: string) => void
}

type PlacementMode = 'backend' | 'frontend' | 'split'

const toProjectSlug = (raw: string): string =>
  raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')

export function WorkflowCreateModal({ hosts, onClose, onCreated }: WorkflowCreateModalProps) {
  const [name, setName] = useState('')
  const [hostId, setHostId] = useState(hosts[0]?.id ?? '')
  const [sourceType, setSourceType] = useState<WorkflowSourceType>('git')
  const [repoUrl, setRepoUrl] = useState('')
  const [branch, setBranch] = useState('main')

  // Placement mode & optional manual path overrides (null = follow detected VPS convention + slug)
  const [userPlacementMode, setUserPlacementMode] = useState<PlacementMode | null>(null)
  const [customDeployPath, setCustomDeployPath] = useState<string | null>(null)
  const [customFrontendPath, setCustomFrontendPath] = useState<string | null>(null)

  const [domain, setDomain] = useState('')
  const [appPort, setAppPort] = useState('')

  // Upload state (either a .zip file or a browser-packed project directory)
  const [selectedArchive, setSelectedArchive] = useState<File | null>(null)
  const [archiveLabel, setArchiveLabel] = useState<string>('')
  const [packingFolder, setPackingFolder] = useState(false)

  // Env vars
  const [envRows, setEnvRows] = useState<Array<{ key: string; value: string }>>([])

  // 8-stage toggles
  const [enableProvision, setEnableProvision] = useState(false)
  const [enableCicdGenerator, setEnableCicdGenerator] = useState(true)
  const [openGithubPr, setOpenGithubPr] = useState(false)
  const [enableDeploy, setEnableDeploy] = useState(true)
  const [enableNginxProxy, setEnableNginxProxy] = useState(false)
  const [enableSslCertbot, setEnableSslCertbot] = useState(false)
  const [certbotEmail, setCertbotEmail] = useState('')
  const [enableMonitoring, setEnableMonitoring] = useState(true)
  const [notifyOnFinish, setNotifyOnFinish] = useState(true)

  const [submitting, setSubmitting] = useState(false)

  // Read-only scan of selected VPS's existing Backend / Frontend directory conventions
  const layoutQuery = useQuery({
    queryKey: ['workflow-host-layout', hostId],
    queryFn: () => workflowsService.inspectHostLayout(hostId),
    enabled: Boolean(hostId),
    staleTime: 60_000,
    retry: false
  })

  const layout = layoutQuery.data
  const slug = toProjectSlug(name) || 'my-app'
  const beBase = layout?.recommendedBackendBase ?? '/var/www'
  const feBase = layout?.recommendedFrontendBase ?? '/var/www'

  const placementMode: PlacementMode = userPlacementMode ?? (layout?.isSplitFeBeConvention ? 'split' : 'backend')

  const defaultDeployPath = placementMode === 'frontend' ? `${feBase}/${slug}` : `${beBase}/${slug}`
  const defaultFrontendPath =
    placementMode === 'split' ? (feBase !== beBase ? `${feBase}/${slug}` : `${feBase}/${slug}-fe`) : ''

  const deployPath = customDeployPath ?? defaultDeployPath
  const frontendDeployPath = placementMode === 'split' ? (customFrontendPath ?? defaultFrontendPath) : ''

  const existingPathsSet = useMemo(
    () => new Set((layout?.existingProjectPaths ?? []).map((p) => p.replace(/\/+$/, ''))),
    [layout]
  )

  const cleanDeploy = deployPath.trim().replace(/\/+$/, '')
  const cleanFrontend = frontendDeployPath.trim().replace(/\/+$/, '')
  const deployPathCollision = Boolean(cleanDeploy && existingPathsSet.has(cleanDeploy))
  const frontendPathCollision = Boolean(
    placementMode === 'split' && cleanFrontend && existingPathsSet.has(cleanFrontend)
  )
  const sameSplitPathError = Boolean(placementMode === 'split' && cleanFrontend && cleanFrontend === cleanDeploy)

  const handleFolderPick = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    setPackingFolder(true)
    try {
      const { zipFile, includedCount } = await packFolderFilesToZip(files)
      setSelectedArchive(zipFile)
      const sizeText =
        zipFile.size >= 1024 * 1024
          ? `${(zipFile.size / (1024 * 1024)).toFixed(2)} MB`
          : `${(zipFile.size / 1024).toFixed(1)} KB`
      setArchiveLabel(`Đã đóng gói ${includedCount} file mã nguồn sạch (${sizeText})`)
      toast.success(`Đã đóng gói ${includedCount} file (tự loại bỏ node_modules/.git/.env).`)
    } catch {
      toast.error('Không thể đóng gói thư mục đã chọn.')
    } finally {
      setPackingFolder(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !hostId) {
      toast.error('Vui lòng nhập tên Workflow và chọn Host đích.')
      return
    }
    if (sourceType === 'git' && !repoUrl.trim()) {
      toast.error('Vui lòng nhập link GitHub / Git repository.')
      return
    }
    if (sourceType === 'upload' && !selectedArchive) {
      toast.error('Vui lòng chọn thư mục dự án hoặc file .zip để đẩy lên.')
      return
    }
    if (deployPathCollision || frontendPathCollision) {
      toast.error('Đường dẫn đã trùng với dự án cũ đang có trên VPS. Vui lòng đặt tên thư mục con mới.')
      return
    }
    if (sameSplitPathError) {
      toast.error('Thư mục Backend và thư mục Frontend tĩnh phải khác nhau khi chọn chế độ Tách đôi.')
      return
    }

    const envMap: Record<string, string> = {}
    for (const row of envRows) {
      const k = row.key.trim()
      if (k) envMap[k] = row.value
    }

    const payload: CreateWorkflowRequest = {
      name: name.trim(),
      hostId,
      sourceType,
      repoUrl: sourceType === 'git' ? repoUrl.trim() : null,
      branch: branch.trim() || 'main',
      deployPath: cleanDeploy,
      frontendDeployPath: placementMode === 'split' && cleanFrontend ? cleanFrontend : null,
      domain: domain.trim() || null,
      appPort: appPort.trim() ? Number(appPort) : null,
      env: Object.keys(envMap).length > 0 ? envMap : undefined,
      enableProvision,
      enableStackDetection: true,
      enableCicdGenerator,
      openGithubPr: sourceType === 'git' ? openGithubPr : false,
      enableDeploy,
      enableNginxProxy: enableNginxProxy || Boolean(domain.trim()),
      enableSslCertbot: Boolean(domain.trim()) && enableSslCertbot,
      certbotEmail: enableSslCertbot && certbotEmail.trim() ? certbotEmail.trim() : null,
      enableMonitoring,
      notifyOnFinish,
      autoRunNow: sourceType === 'git'
    }

    setSubmitting(true)
    try {
      const created = await workflowsService.createWorkflow(payload)
      if (sourceType === 'upload' && selectedArchive) {
        const uploadRun = await workflowsService.uploadArchiveAndRun(created.workflow.id, selectedArchive)
        toast.success('Đã tạo Workflow, tải gói dự án lên và bắt đầu chạy tự động A→Z!')
        onCreated(created.workflow.id, uploadRun.id)
      } else {
        toast.success('Đã khởi tạo và kích hoạt Workflow tự động hoá A→Z!')
        onCreated(created.workflow.id, created.initialRun?.id)
      }
    } catch (err: unknown) {
      toast.error(err instanceof ApiError ? err.message : 'Không thể tạo Workflow.')
    } finally {
      setSubmitting(false)
    }
  }

  const folderInputAttrs = { webkitdirectory: '', directory: '' } as Record<string, string>

  return (
    <div className='fixed inset-0 z-50 flex items-center justify-center p-4'>
      <div
        className='absolute inset-0'
        style={{ background: 'rgba(15,23,42,0.55)', backdropFilter: 'blur(2px)' }}
        onClick={onClose}
      />

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className='relative z-10 w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-3xl p-6 space-y-5'
        style={{
          background: 'var(--color-surface)',
          border: '2.5px solid var(--text)',
          boxShadow: 'var(--clay-shadow-md)'
        }}
      >
        <div className='flex items-start justify-between gap-3'>
          <div>
            <h2 className='text-xl font-extrabold flex items-center gap-2'>
              <Zap size={20} /> Tạo Workflow Tự động hoá trọn gói (A → Z)
            </h2>
            <p className='text-xs mt-0.5' style={{ color: 'var(--color-muted)' }}>
              Nhận nguồn dự án → Nhận diện Stack & Quy ước thư mục VPS → Sinh CI/CD → Build & Deploy → Giám sát
            </p>
          </div>
          <button
            type='button'
            onClick={onClose}
            className='w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer'
            style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Basic Info */}
        <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
          <div>
            <label className='block text-xs font-bold mb-1'>Tên Workflow / Dự án *</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder='Ví dụ: MuaHo BanGium Production'
              className='w-full px-3 py-2 rounded-xl text-xs font-semibold'
              style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
            />
          </div>

          <div>
            <label className='block text-xs font-bold mb-1'>Máy chủ triển khai (Host) *</label>
            <select
              required
              value={hostId}
              onChange={(e) => {
                setHostId(e.target.value)
                setCustomDeployPath(null)
                setCustomFrontendPath(null)
                setUserPlacementMode(null)
              }}
              className='w-full px-3 py-2 rounded-xl text-xs font-semibold'
              style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
            >
              <option value=''>-- Chọn máy chủ SSH --</option>
              {hosts.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} ({h.username}@{h.hostname}:{h.port})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Source Mode Selector */}
        <div className='space-y-3'>
          <label className='block text-xs font-bold'>Nguồn mã nguồn dự án</label>
          <div className='grid grid-cols-1 sm:grid-cols-2 gap-2'>
            <button
              type='button'
              onClick={() => setSourceType('git')}
              className='flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-bold cursor-pointer'
              style={
                sourceType === 'git'
                  ? {
                      background: 'var(--cta)',
                      color: '#fff',
                      border: '2px solid var(--text)',
                      boxShadow: '2px 2px 0 var(--text)'
                    }
                  : { background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }
              }
            >
              <GitBranch size={15} /> Lấy từ Link GitHub / Git URL
            </button>

            <button
              type='button'
              onClick={() => setSourceType('upload')}
              className='flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-bold cursor-pointer'
              style={
                sourceType === 'upload'
                  ? {
                      background: 'var(--cta)',
                      color: '#fff',
                      border: '2px solid var(--text)',
                      boxShadow: '2px 2px 0 var(--text)'
                    }
                  : { background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }
              }
            >
              <FolderUp size={15} /> Đẩy Project từ máy tính lên (Thư mục / .ZIP)
            </button>
          </div>

          {sourceType === 'git' ? (
            <div className='grid grid-cols-1 sm:grid-cols-3 gap-3'>
              <div className='sm:col-span-2'>
                <label className='block text-xs font-bold mb-1'>Repository URL (https:// hoặc git@) *</label>
                <input
                  value={repoUrl}
                  onChange={(e) => setRepoUrl(e.target.value)}
                  placeholder='https://github.com/username/my-project.git'
                  className='w-full px-3 py-2 rounded-xl text-xs font-mono'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                />
              </div>
              <div>
                <label className='block text-xs font-bold mb-1'>Nhánh (Branch)</label>
                <input
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  placeholder='main'
                  className='w-full px-3 py-2 rounded-xl text-xs font-mono'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                />
              </div>
            </div>
          ) : (
            <div
              className='rounded-2xl p-4 space-y-3'
              style={{ background: 'var(--color-bg)', border: '1.5px dashed var(--color-border)' }}
            >
              <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
                Chọn nguyên <b>thư mục dự án</b> trên máy (trình duyệt tự loại bỏ <code>node_modules</code>,{' '}
                <code>.git</code>, <code>dist</code>, <code>.env</code> và nén ZIP tối đa 150 MB) hoặc chọn sẵn file{' '}
                <code>.zip</code>.
              </p>

              <div className='flex flex-wrap gap-2'>
                <label
                  className='inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white cursor-pointer'
                  style={{ background: 'var(--primary)', border: '1.5px solid var(--text)' }}
                >
                  <FolderUp size={14} />
                  {packingFolder ? 'Đang đóng gói...' : 'Chọn thư mục code trên máy'}
                  <input
                    type='file'
                    multiple
                    {...folderInputAttrs}
                    className='hidden'
                    onChange={(e) => void handleFolderPick(e.target.files)}
                  />
                </label>

                <label
                  className='inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer'
                  style={{ background: 'var(--color-surface)', border: '1.5px solid var(--color-border)' }}
                >
                  <Upload size={14} />
                  Hoặc chọn file .ZIP
                  <input
                    type='file'
                    accept='.zip,application/zip'
                    className='hidden'
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null
                      setSelectedArchive(f)
                      if (!f) {
                        setArchiveLabel('')
                      } else {
                        const sz =
                          f.size >= 1024 * 1024
                            ? `${(f.size / (1024 * 1024)).toFixed(2)} MB`
                            : `${(f.size / 1024).toFixed(1)} KB`
                        setArchiveLabel(`${f.name} (${sz})`)
                      }
                    }}
                  />
                </label>
              </div>

              {archiveLabel && <p className='text-xs font-bold font-mono'>{archiveLabel}</p>}
            </div>
          )}
        </div>

        {/* Smart VPS FE/BE Directory Convention Panel */}
        <div
          className='rounded-2xl p-4 space-y-3'
          style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
        >
          <div className='flex items-center justify-between gap-2 flex-wrap'>
            <div className='flex items-center gap-1.5 text-xs font-extrabold'>
              <FolderSearch size={15} /> Quy ước bố trí thư mục Backend / Frontend trên VPS
            </div>
            {hostId && (
              <button
                type='button'
                onClick={() => void layoutQuery.refetch()}
                disabled={layoutQuery.isFetching}
                className='inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer'
                style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}
              >
                <RefreshCw size={11} className={layoutQuery.isFetching ? 'animate-spin' : ''} /> Quét lại VPS
              </button>
            )}
          </div>

          {layoutQuery.isLoading ? (
            <p className='text-xs flex items-center gap-1.5' style={{ color: 'var(--color-muted)' }}>
              <Loader2 size={13} className='animate-spin' /> Đang đọc cấu trúc PM2, Nginx và phân vùng đĩa trên VPS...
            </p>
          ) : layout ? (
            <div className='space-y-2'>
              <p className='text-xs font-semibold flex items-center gap-1.5'>
                <CheckCircle2 size={14} style={{ color: '#22c55e' }} />
                {layout.detectedSummary}
              </p>

              {layout.candidates.length > 0 && (
                <div className='flex flex-wrap gap-1.5 text-[11px]'>
                  {layout.candidates.map((cand) => (
                    <button
                      key={cand.path}
                      type='button'
                      onClick={() => {
                        if (cand.role === 'frontend') {
                          if (placementMode === 'split') setCustomFrontendPath(`${cand.path}/${slug}`)
                          else {
                            setUserPlacementMode('frontend')
                            setCustomDeployPath(`${cand.path}/${slug}`)
                          }
                        } else {
                          setCustomDeployPath(`${cand.path}/${slug}`)
                        }
                      }}
                      className='px-2.5 py-1 rounded-lg font-mono cursor-pointer text-left'
                      style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}
                      title={
                        cand.sampleProjects.length > 0
                          ? `Dự án đang có: ${cand.sampleProjects.join(', ')}`
                          : 'Bấm để chọn làm thư mục gốc'
                      }
                    >
                      <b>{cand.path}</b>{' '}
                      <span style={{ color: 'var(--color-muted)' }}>
                        ({cand.role === 'backend' ? 'BE' : cand.role === 'frontend' ? 'FE' : 'Chung'} ·{' '}
                        {cand.projectCount} app{cand.freeGb !== null ? ` · trống ${cand.freeGb}GB` : ''})
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
              Chọn Host đã xác minh SSH để tự động gợi ý đúng thư mục đặt Backend & Frontend của VPS.
            </p>
          )}

          {/* 3 Placement Mode Buttons */}
          <div className='grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1'>
            <button
              type='button'
              onClick={() => {
                setUserPlacementMode('split')
                setCustomDeployPath(null)
                setCustomFrontendPath(null)
              }}
              className='flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer'
              style={
                placementMode === 'split'
                  ? {
                      background: 'var(--primary)',
                      color: '#fff',
                      border: '1.5px solid var(--text)'
                    }
                  : { background: 'var(--color-surface)', border: '1px solid var(--color-border)' }
              }
            >
              <Layers size={13} /> Fullstack (Tách riêng BE + FE)
            </button>

            <button
              type='button'
              onClick={() => {
                setUserPlacementMode('backend')
                setCustomDeployPath(null)
              }}
              className='flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer'
              style={
                placementMode === 'backend'
                  ? {
                      background: 'var(--primary)',
                      color: '#fff',
                      border: '1.5px solid var(--text)'
                    }
                  : { background: 'var(--color-surface)', border: '1px solid var(--color-border)' }
              }
            >
              Chỉ Backend / Đặt 1 chỗ
            </button>

            <button
              type='button'
              onClick={() => {
                setUserPlacementMode('frontend')
                setCustomDeployPath(null)
              }}
              className='flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer'
              style={
                placementMode === 'frontend'
                  ? {
                      background: 'var(--primary)',
                      color: '#fff',
                      border: '1.5px solid var(--text)'
                    }
                  : { background: 'var(--color-surface)', border: '1px solid var(--color-border)' }
              }
            >
              Chỉ Frontend / Web tĩnh
            </button>
          </div>

          {/* Deploy Path Inputs */}
          <div className={placementMode === 'split' ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : 'space-y-1'}>
            <div>
              <label className='block text-xs font-bold mb-1'>
                {placementMode === 'split'
                  ? 'Thư mục Backend / API trên VPS *'
                  : placementMode === 'frontend'
                    ? 'Thư mục Frontend trên VPS *'
                    : 'Thư mục triển khai trên VPS *'}
              </label>
              <input
                required
                value={deployPath}
                onChange={(e) => setCustomDeployPath(e.target.value)}
                placeholder={`${beBase}/${slug}`}
                className='w-full px-3 py-2 rounded-xl text-xs font-mono'
                style={{
                  background: 'var(--color-surface)',
                  border: deployPathCollision ? '2px solid var(--color-down)' : '1.5px solid var(--color-border)'
                }}
              />
              {deployPathCollision && (
                <p
                  className='text-[11px] font-bold mt-1 flex items-center gap-1'
                  style={{ color: 'var(--color-down)' }}
                >
                  <AlertTriangle size={12} /> Trùng thư mục dự án cũ đang có trên VPS! Hãy đổi tên đuôi khác.
                </p>
              )}
            </div>

            {placementMode === 'split' && (
              <div>
                <label className='block text-xs font-bold mb-1'>Thư mục xuất bản Frontend tĩnh (Nginx root) *</label>
                <input
                  required
                  value={frontendDeployPath}
                  onChange={(e) => setCustomFrontendPath(e.target.value)}
                  placeholder={`${feBase}/${slug}`}
                  className='w-full px-3 py-2 rounded-xl text-xs font-mono'
                  style={{
                    background: 'var(--color-surface)',
                    border:
                      frontendPathCollision || sameSplitPathError
                        ? '2px solid var(--color-down)'
                        : '1.5px solid var(--color-border)'
                  }}
                />
                {frontendPathCollision && (
                  <p
                    className='text-[11px] font-bold mt-1 flex items-center gap-1'
                    style={{ color: 'var(--color-down)' }}
                  >
                    <AlertTriangle size={12} /> Trùng thư mục Frontend của dự án cũ trên VPS!
                  </p>
                )}
                {sameSplitPathError && (
                  <p
                    className='text-[11px] font-bold mt-1 flex items-center gap-1'
                    style={{ color: 'var(--color-down)' }}
                  >
                    <AlertTriangle size={12} /> Đường dẫn FE tĩnh phải khác đường dẫn BE.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Domain & Port */}
        <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
          <div>
            <label className='block text-xs font-bold mb-1'>Tên miền gắn Web (tuỳ chọn)</label>
            <input
              value={domain}
              onChange={(e) => {
                setDomain(e.target.value)
                if (e.target.value.trim()) setEnableNginxProxy(true)
              }}
              placeholder='app.domain.com'
              className='w-full px-3 py-2 rounded-xl text-xs font-mono'
              style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
            />
          </div>

          <div>
            <label className='block text-xs font-bold mb-1'>Cổng chạy App (trống = tự dò cổng trống)</label>
            <input
              type='number'
              min={1}
              max={65535}
              value={appPort}
              onChange={(e) => setAppPort(e.target.value)}
              placeholder='Tự né cổng bận trên VPS (3100–3199)'
              className='w-full px-3 py-2 rounded-xl text-xs font-mono'
              style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
            />
          </div>
        </div>

        {/* Encrypted Env Vars */}
        <div className='space-y-2'>
          <div className='flex items-center justify-between'>
            <label className='text-xs font-bold'>Biến môi trường .env (mã hoá AES-256-GCM, truyền qua stdin)</label>
            <button
              type='button'
              onClick={() => setEnvRows((prev) => [...prev, { key: '', value: '' }])}
              className='inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer'
              style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
            >
              <Plus size={12} /> Thêm biến
            </button>
          </div>

          {envRows.map((row, idx) => (
            <div key={idx} className='flex items-center gap-2'>
              <input
                value={row.key}
                onChange={(e) =>
                  setEnvRows((prev) =>
                    prev.map((r, i) => (i === idx ? { ...r, key: e.target.value.toUpperCase() } : r))
                  )
                }
                placeholder='DATABASE_URL'
                className='w-44 px-2.5 py-1.5 rounded-xl text-xs font-mono'
                style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
              />
              <input
                type='password'
                value={row.value}
                onChange={(e) =>
                  setEnvRows((prev) => prev.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r)))
                }
                placeholder='Giá trị bí mật...'
                className='flex-1 px-2.5 py-1.5 rounded-xl text-xs font-mono'
                style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
              />
              <button
                type='button'
                onClick={() => setEnvRows((prev) => prev.filter((_, i) => i !== idx))}
                className='p-1.5 rounded-lg cursor-pointer'
                style={{ color: 'var(--color-down)' }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>

        {/* Pipeline Stage Checkboxes */}
        <div
          className='rounded-2xl p-4 space-y-2.5 text-xs font-semibold'
          style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
        >
          <p className='font-extrabold'>Các khâu tự động hoá trong Workflow:</p>
          <div className='grid grid-cols-1 sm:grid-cols-2 gap-2'>
            <label className='flex items-center gap-2 cursor-pointer'>
              <input type='checkbox' checked={enableProvision} onChange={(e) => setEnableProvision(e.target.checked)} />
              1. Tự cài đặt Docker/Nginx nếu VPS mới trắng
            </label>

            <label className='flex items-center gap-2 cursor-pointer'>
              <input
                type='checkbox'
                checked={enableCicdGenerator}
                onChange={(e) => setEnableCicdGenerator(e.target.checked)}
              />
              2. Nhận diện Stack & Tự sinh bộ file CI/CD chuẩn
            </label>

            {sourceType === 'git' && enableCicdGenerator && (
              <label className='flex items-center gap-2 cursor-pointer'>
                <input type='checkbox' checked={openGithubPr} onChange={(e) => setOpenGithubPr(e.target.checked)} />↳ Tự
                mở Pull Request <code>shelldeck/ci-setup</code> (nếu đã nối GitHub OAuth)
              </label>
            )}

            <label className='flex items-center gap-2 cursor-pointer'>
              <input type='checkbox' checked={enableDeploy} onChange={(e) => setEnableDeploy(e.target.checked)} />
              3. Build Production & Phát hành Release (tự Rollback nếu lỗi)
            </label>

            <label className='flex items-center gap-2 cursor-pointer'>
              <input
                type='checkbox'
                checked={enableNginxProxy}
                onChange={(e) => setEnableNginxProxy(e.target.checked)}
              />
              4. Tự cấu hình Nginx Reverse Proxy (kiểm tra <code>nginx -t</code>)
            </label>

            {domain.trim() && enableNginxProxy && (
              <label className='flex items-center gap-2 cursor-pointer'>
                <input
                  type='checkbox'
                  checked={enableSslCertbot}
                  onChange={(e) => setEnableSslCertbot(e.target.checked)}
                />
                ↳ Tự cấp HTTPS Let&apos;s Encrypt (Certbot)
              </label>
            )}

            <label className='flex items-center gap-2 cursor-pointer'>
              <input
                type='checkbox'
                checked={enableMonitoring}
                onChange={(e) => setEnableMonitoring(e.target.checked)}
              />
              5. Tự bật Giám sát Website/SSL + Cảnh báo CPU/RAM/Disk/Down
            </label>

            <label className='flex items-center gap-2 cursor-pointer'>
              <input type='checkbox' checked={notifyOnFinish} onChange={(e) => setNotifyOnFinish(e.target.checked)} />
              6. Gửi thông báo hoàn tất/sự cố về Telegram / Email / Webhook
            </label>
          </div>

          {enableSslCertbot && domain.trim() && (
            <div className='pt-2'>
              <input
                type='email'
                value={certbotEmail}
                onChange={(e) => setCertbotEmail(e.target.value)}
                placeholder='Email nhận thông báo chứng chỉ Let’s Encrypt (bắt buộc khi bật SSL)...'
                className='w-full px-3 py-1.5 rounded-xl text-xs font-mono'
                style={{ background: 'var(--color-surface)', border: '1.5px solid var(--color-border)' }}
              />
            </div>
          )}
        </div>

        <div className='flex justify-end gap-2 pt-2'>
          <button
            type='button'
            onClick={onClose}
            className='px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer'
            style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
          >
            Huỷ
          </button>

          <button
            type='submit'
            disabled={submitting || packingFolder || deployPathCollision || frontendPathCollision || sameSplitPathError}
            className='flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50'
            style={{
              background: 'var(--cta)',
              border: '2px solid var(--text)',
              boxShadow: '3px 3px 0 var(--text)'
            }}
          >
            {submitting ? <Loader2 size={15} className='animate-spin' /> : <Zap size={15} />}
            {submitting ? 'Đang khởi chạy...' : 'Tạo & Chạy tự động hoá ngay'}
          </button>
        </div>
      </form>
    </div>
  )
}
