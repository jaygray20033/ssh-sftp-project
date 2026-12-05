import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { ModalCloseBtn, ModalOverlay } from '@components/ui/Modal'
import type {
  CreateProjectRequest,
  Host,
  PresetDefinition,
  Project,
  ProjectPreset,
  UpdateProjectRequest
} from '@lib/types'

interface EnvRow {
  key: string
  value: string
  existing: boolean
}

export function ProjectModal({
  project,
  hosts,
  presets,
  saving,
  onClose,
  onCreate,
  onUpdate
}: {
  project: Project | null
  hosts: Host[]
  presets: PresetDefinition[]
  saving: boolean
  onClose: () => void
  onCreate: (body: CreateProjectRequest) => Promise<void>
  onUpdate: (id: string, body: UpdateProjectRequest) => Promise<void>
}) {
  const isEdit = Boolean(project)

  const [name, setName] = useState(project?.name ?? '')
  const [hostId, setHostId] = useState(project?.hostId ?? hosts[0]?.id ?? '')
  const [preset, setPreset] = useState<ProjectPreset>(project?.preset ?? 'node-pm2')
  const [repoUrl, setRepoUrl] = useState(project?.repoUrl ?? '')
  const [branch, setBranch] = useState(project?.branch ?? 'main')
  const [deployPath, setDeployPath] = useState(project?.deployPath ?? '/var/www/my-app')
  const [installCommand, setInstallCommand] = useState(project?.installCommand ?? '')
  const [buildCommand, setBuildCommand] = useState(project?.buildCommand ?? '')
  const [startCommand, setStartCommand] = useState(project?.startCommand ?? '')
  const [healthCheckUrl, setHealthCheckUrl] = useState(project?.healthCheckUrl ?? '')
  const [autoRollback, setAutoRollback] = useState(project?.autoRollback ?? true)
  const [keepReleases, setKeepReleases] = useState(project?.keepReleases ?? 5)
  const [webhookSecret, setWebhookSecret] = useState('')
  const [envRows, setEnvRows] = useState<EnvRow[]>(() =>
    project ? project.envKeys.map((k) => ({ key: k, value: '', existing: true })) : []
  )

  // Pre-fill commands from preset on create mode when user switches preset
  useEffect(() => {
    if (isEdit) return
    const def = presets.find((p) => p.id === preset)
    if (def) {
      setInstallCommand(def.installCommand)
      setBuildCommand(def.buildCommand)
      setStartCommand(def.startCommand)
    }
  }, [preset, presets, isEdit])

  const handlePresetChange = (next: ProjectPreset) => {
    setPreset(next)
    if (isEdit) {
      const def = presets.find((p) => p.id === next)
      if (def) {
        setInstallCommand(def.installCommand)
        setBuildCommand(def.buildCommand)
        setStartCommand(def.startCommand)
      }
    }
  }

  const addEnvRow = () => setEnvRows((prev) => [...prev, { key: '', value: '', existing: false }])

  const removeEnvRow = (idx: number) => setEnvRows((prev) => prev.filter((_, i) => i !== idx))

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!isEdit) {
      const envObj: Record<string, string> = {}
      for (const row of envRows) {
        const k = row.key.trim()
        if (k) envObj[k] = row.value
      }
      await onCreate({
        name: name.trim(),
        hostId,
        repoUrl: repoUrl.trim(),
        branch: branch.trim() || 'main',
        deployPath: deployPath.trim(),
        preset,
        installCommand,
        buildCommand,
        startCommand,
        healthCheckUrl: healthCheckUrl.trim() || null,
        autoRollback,
        keepReleases: Number(keepReleases),
        ...(webhookSecret.trim() ? { webhookSecret: webhookSecret.trim() } : {}),
        ...(Object.keys(envObj).length > 0 ? { env: envObj } : {})
      })
      return
    }

    const envPatch: Record<string, string | null> = {}
    const currentKeys = new Set(envRows.map((r) => r.key.trim()).filter(Boolean))
    for (const oldKey of project!.envKeys) {
      if (!currentKeys.has(oldKey)) {
        envPatch[oldKey] = null
      }
    }
    for (const row of envRows) {
      const k = row.key.trim()
      if (!k) continue
      // Empty value on existing key preserves stored encrypted value
      envPatch[k] = row.value
    }

    await onUpdate(project!.id, {
      name: name.trim(),
      hostId,
      repoUrl: repoUrl.trim(),
      branch: branch.trim(),
      deployPath: deployPath.trim(),
      preset,
      installCommand,
      buildCommand,
      startCommand,
      healthCheckUrl: healthCheckUrl.trim() || null,
      autoRollback,
      keepReleases: Number(keepReleases),
      ...(webhookSecret.trim() ? { webhookSecret: webhookSecret.trim() } : {}),
      env: envPatch
    })
  }

  const inputStyle = {
    background: 'var(--color-bg)',
    border: '1.5px solid var(--color-border)'
  }

  return (
    <ModalOverlay onClose={onClose}>
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className='w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl p-6 space-y-4'
        style={{
          background: 'var(--color-surface)',
          border: '2px solid var(--text)',
          boxShadow: '6px 6px 0 var(--text)'
        }}
      >
        <div className='flex items-center justify-between'>
          <h2 className='text-lg font-extrabold'>{isEdit ? 'Sửa cấu hình Project' : 'Tạo Project mới'}</h2>
          <ModalCloseBtn onClose={onClose} />
        </div>

        <div className='grid sm:grid-cols-2 gap-3 text-sm'>
          <div>
            <label className='block text-xs font-bold mb-1'>Tên project</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder='jobviet-web'
              className='w-full px-3 py-2 rounded-xl text-sm'
              style={inputStyle}
            />
          </div>

          <div>
            <label className='block text-xs font-bold mb-1'>Máy chủ đích (Host)</label>
            <select
              required
              value={hostId}
              onChange={(e) => setHostId(e.target.value)}
              className='w-full px-3 py-2 rounded-xl text-sm'
              style={inputStyle}
            >
              <option value='' disabled>
                -- Chọn host --
              </option>
              {hosts.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} ({h.username}@{h.hostname})
                </option>
              ))}
            </select>
          </div>

          <div className='sm:col-span-2'>
            <label className='block text-xs font-bold mb-1'>Repository URL (https:// hoặc git@...)</label>
            <input
              required
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
              placeholder='git@github.com:org/repo.git'
              className='w-full px-3 py-2 rounded-xl text-sm font-mono'
              style={inputStyle}
            />
          </div>

          <div>
            <label className='block text-xs font-bold mb-1'>Branch</label>
            <input
              required
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              placeholder='main'
              className='w-full px-3 py-2 rounded-xl text-sm font-mono'
              style={inputStyle}
            />
          </div>

          <div>
            <label className='block text-xs font-bold mb-1'>Thư mục deploy tuyệt đối</label>
            <input
              required
              value={deployPath}
              onChange={(e) => setDeployPath(e.target.value)}
              placeholder='/var/www/my-app'
              className='w-full px-3 py-2 rounded-xl text-sm font-mono'
              style={inputStyle}
            />
          </div>

          <div>
            <label className='block text-xs font-bold mb-1'>Preset</label>
            <select
              value={preset}
              onChange={(e) => handlePresetChange(e.target.value as ProjectPreset)}
              className='w-full px-3 py-2 rounded-xl text-sm'
              style={inputStyle}
            >
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className='block text-xs font-bold mb-1'>Số bản release giữ lại</label>
            <input
              type='number'
              min={1}
              max={50}
              required
              value={keepReleases}
              onChange={(e) => setKeepReleases(Number(e.target.value))}
              className='w-full px-3 py-2 rounded-xl text-sm'
              style={inputStyle}
            />
          </div>

          <div className='sm:col-span-2'>
            <label className='block text-xs font-bold mb-1'>Lệnh cài đặt (Install command)</label>
            <input
              value={installCommand}
              onChange={(e) => setInstallCommand(e.target.value)}
              placeholder='pnpm install --frozen-lockfile'
              className='w-full px-3 py-2 rounded-xl text-xs font-mono'
              style={inputStyle}
            />
          </div>

          <div className='sm:col-span-2'>
            <label className='block text-xs font-bold mb-1'>Lệnh build (Build command)</label>
            <input
              value={buildCommand}
              onChange={(e) => setBuildCommand(e.target.value)}
              placeholder='pnpm run build'
              className='w-full px-3 py-2 rounded-xl text-xs font-mono'
              style={inputStyle}
            />
          </div>

          <div className='sm:col-span-2'>
            <label className='block text-xs font-bold mb-1'>Lệnh khởi động lại (Start / Restart command)</label>
            <input
              value={startCommand}
              onChange={(e) => setStartCommand(e.target.value)}
              placeholder='pm2 restart app'
              className='w-full px-3 py-2 rounded-xl text-xs font-mono'
              style={inputStyle}
            />
          </div>

          <div>
            <label className='block text-xs font-bold mb-1'>Health Check URL (tuỳ chọn)</label>
            <input
              value={healthCheckUrl}
              onChange={(e) => setHealthCheckUrl(e.target.value)}
              placeholder='https://example.com/health'
              className='w-full px-3 py-2 rounded-xl text-xs font-mono'
              style={inputStyle}
            />
          </div>

          <div>
            <label className='block text-xs font-bold mb-1'>GitHub Webhook Secret (HMAC)</label>
            <input
              type='password'
              autoComplete='off'
              value={webhookSecret}
              onChange={(e) => setWebhookSecret(e.target.value)}
              placeholder={
                isEdit && project?.hasWebhookSecret
                  ? '•••••••• (để trống để giữ nguyên)'
                  : 'Tối thiểu 8 ký tự (tuỳ chọn)'
              }
              className='w-full px-3 py-2 rounded-xl text-xs font-mono'
              style={inputStyle}
            />
          </div>

          <div className='sm:col-span-2 flex items-center gap-2 pt-1'>
            <input
              id='auto-rollback'
              type='checkbox'
              checked={autoRollback}
              onChange={(e) => setAutoRollback(e.target.checked)}
              className='rounded cursor-pointer'
            />
            <label htmlFor='auto-rollback' className='text-xs font-bold cursor-pointer'>
              Tự động rollback về release trước nếu Health Check thất bại
            </label>
          </div>
        </div>

        {/* Encrypted Env Vars Table */}
        <div className='space-y-2 pt-2' style={{ borderTop: '1px solid var(--color-border)' }}>
          <div className='flex items-center justify-between'>
            <div>
              <span className='text-xs font-extrabold'>Biến môi trường (.env mã hoá AES-256-GCM)</span>
              <p className='text-[11px]' style={{ color: 'var(--color-muted)' }}>
                Tên biến theo chuẩn <span className='font-mono'>A-Z0-9_</span>. Giá trị được nạp qua stdin vào{' '}
                <span className='font-mono'>shared/.env</span> và không bao giờ hiện lại.
              </p>
            </div>
            <button
              type='button'
              onClick={addEnvRow}
              className='flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer'
              style={inputStyle}
            >
              <Plus size={13} />
              Thêm biến
            </button>
          </div>

          {envRows.length > 0 && (
            <div className='space-y-2'>
              {envRows.map((row, idx) => (
                <div key={idx} className='flex items-center gap-2'>
                  <input
                    required
                    disabled={row.existing}
                    value={row.key}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase()
                      setEnvRows((prev) => prev.map((r, i) => (i === idx ? { ...r, key: val } : r)))
                    }}
                    placeholder='DATABASE_URL'
                    className='w-2/5 px-3 py-1.5 rounded-xl text-xs font-mono disabled:opacity-75'
                    style={inputStyle}
                  />
                  <input
                    type='password'
                    autoComplete='off'
                    value={row.value}
                    onChange={(e) => {
                      const val = e.target.value
                      setEnvRows((prev) => prev.map((r, i) => (i === idx ? { ...r, value: val } : r)))
                    }}
                    placeholder={row.existing ? '•••••••• (để trống để giữ nguyên)' : 'Giá trị bí mật'}
                    className='flex-1 px-3 py-1.5 rounded-xl text-xs font-mono'
                    style={inputStyle}
                  />
                  <button
                    type='button'
                    onClick={() => removeEnvRow(idx)}
                    aria-label='Xoá biến'
                    className='p-1.5 rounded-lg cursor-pointer'
                    style={{ color: 'var(--color-down)' }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className='flex justify-end gap-2 pt-2'>
          <button
            type='button'
            onClick={onClose}
            className='px-4 py-2 rounded-xl text-xs font-bold cursor-pointer'
            style={inputStyle}
          >
            Huỷ
          </button>
          <button
            type='submit'
            disabled={saving}
            className='px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50'
            style={{ background: 'var(--cta)', border: '1.5px solid var(--text)' }}
          >
            {isEdit ? 'Lưu thay đổi' : 'Tạo Project'}
          </button>
        </div>
      </form>
    </ModalOverlay>
  )
}
