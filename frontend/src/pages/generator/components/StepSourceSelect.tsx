import { useState } from 'react'
import { FolderSearch, FileCode2, Sparkles, ArrowRight } from 'lucide-react'
import type { DetectStackResponse, Project } from '@lib/types'
import { SAMPLE_MANIFEST_PRESETS } from '../constants'

interface StepSourceSelectProps {
  projects: Project[]
  selectedProjectId: string
  onSelectProjectId: (id: string) => void
  onDetectProject: (projectId: string) => Promise<DetectStackResponse>
  onDetectManual: (files: string[], contents: Record<string, string>) => Promise<DetectStackResponse>
  isDetecting: boolean
}

export function StepSourceSelect({
  projects,
  selectedProjectId,
  onSelectProjectId,
  onDetectProject,
  onDetectManual,
  isDetecting
}: StepSourceSelectProps) {
  const [sourceTab, setSourceTab] = useState<'project' | 'manual'>(
    selectedProjectId || projects.length > 0 ? 'project' : 'manual'
  )
  const [filesText, setFilesText] = useState<string>(SAMPLE_MANIFEST_PRESETS[0].files.join('\n'))
  const [manifestName, setManifestName] = useState<string>(SAMPLE_MANIFEST_PRESETS[0].manifestName)
  const [manifestContent, setManifestContent] = useState<string>(SAMPLE_MANIFEST_PRESETS[0].manifestContent)

  const applySample = (sampleId: string) => {
    const sample = SAMPLE_MANIFEST_PRESETS.find((p) => p.id === sampleId)
    if (!sample) return
    setFilesText(sample.files.join('\n'))
    setManifestName(sample.manifestName)
    setManifestContent(sample.manifestContent)
  }

  const handleManualSubmit = async () => {
    const files = filesText
      .split(/\r?\n|,/)
      .map((f) => f.trim())
      .filter(Boolean)
    const contents: Record<string, string> = {}
    if (manifestName.trim() && manifestContent.trim()) {
      contents[manifestName.trim()] = manifestContent
    }
    await onDetectManual(files, contents)
  }

  const activeProject = projects.find((p) => p.id === selectedProjectId)

  return (
    <div
      className='rounded-3xl p-6 space-y-6'
      style={{
        background: 'var(--color-surface)',
        border: '2px solid var(--color-border)',
        boxShadow: 'var(--clay-shadow-md)'
      }}
    >
      <div className='flex flex-wrap gap-2'>
        <button
          type='button'
          onClick={() => setSourceTab('project')}
          className='flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-bold cursor-pointer transition-all'
          style={
            sourceTab === 'project'
              ? {
                  background: 'var(--cta)',
                  color: '#fff',
                  border: '2px solid var(--text)',
                  boxShadow: '2px 2px 0 var(--text)'
                }
              : { background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }
          }
        >
          <FolderSearch size={15} />
          Từ Project trên ShellDeck (SFTP)
        </button>

        <button
          type='button'
          onClick={() => setSourceTab('manual')}
          className='flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-bold cursor-pointer transition-all'
          style={
            sourceTab === 'manual'
              ? {
                  background: 'var(--cta)',
                  color: '#fff',
                  border: '2px solid var(--text)',
                  boxShadow: '2px 2px 0 var(--text)'
                }
              : { background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }
          }
        >
          <FileCode2 size={15} />
          Dán Manifest / Chọn mẫu nhanh
        </button>
      </div>

      {sourceTab === 'project' ? (
        <div className='space-y-4'>
          <p className='text-sm' style={{ color: 'var(--color-muted)' }}>
            ShellDeck sẽ kết nối qua SFTP tới thư mục deploy của Project để đọc các file manifest an toàn (
            <code>package.json</code>, <code>composer.json</code>, <code>requirements.txt</code>,{' '}
            <code>Dockerfile</code>) — tuyệt đối không đọc <code>.env</code> hay khoá bí mật.
          </p>

          {projects.length === 0 ? (
            <div
              className='rounded-2xl p-4 text-sm'
              style={{ background: 'var(--color-bg)', border: '1.5px dashed var(--color-border)' }}
            >
              Bạn chưa tạo Project nào trong mục <b>Projects</b>. Bạn có thể chuyển sang tab{' '}
              <b>Dán Manifest / Chọn mẫu nhanh</b> để sinh bộ file CI/CD ngay lập tức.
            </div>
          ) : (
            <div className='space-y-4'>
              <div>
                <label className='block text-xs font-bold mb-1.5'>Chọn Project</label>
                <select
                  value={selectedProjectId}
                  onChange={(e) => onSelectProjectId(e.target.value)}
                  className='w-full px-3.5 py-2.5 rounded-xl text-sm font-semibold'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                >
                  <option value=''>-- Chọn một Project --</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.preset} · {p.branch} · {p.deployPath})
                    </option>
                  ))}
                </select>
              </div>

              {activeProject && (
                <div
                  className='rounded-2xl p-4 text-xs space-y-1'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                >
                  <p className='font-bold text-sm'>{activeProject.name}</p>
                  <p className='font-mono' style={{ color: 'var(--color-muted)' }}>
                    Repo: {activeProject.repoUrl} (nhánh: {activeProject.branch})
                  </p>
                  <p className='font-mono' style={{ color: 'var(--color-muted)' }}>
                    Thư mục quét SFTP: {activeProject.deployPath}/current
                  </p>
                  <p style={{ color: 'var(--color-muted)' }}>
                    Webhook Secret:{' '}
                    <b>
                      {activeProject.hasWebhookSecret ? 'Đã cấu hình' : 'Chưa đặt (có thể đặt trong Cấu hình Project)'}
                    </b>
                  </p>
                </div>
              )}

              <div className='flex justify-end'>
                <button
                  type='button'
                  disabled={!selectedProjectId || isDetecting}
                  onClick={() => void onDetectProject(selectedProjectId)}
                  className='flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white cursor-pointer disabled:opacity-50'
                  style={{
                    background: 'var(--cta)',
                    border: '2px solid var(--text)',
                    boxShadow: '3px 3px 0 var(--text)'
                  }}
                >
                  {isDetecting ? 'Đang quét qua SFTP...' : 'Quét tự động & Tiếp tục'}
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className='space-y-4'>
          <div>
            <p className='text-xs font-bold mb-2 flex items-center gap-1.5'>
              <Sparkles size={14} /> Mẫu dự án nhanh (nhấn để điền sẵn):
            </p>
            <div className='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5'>
              {SAMPLE_MANIFEST_PRESETS.map((sample) => (
                <button
                  key={sample.id}
                  type='button'
                  onClick={() => applySample(sample.id)}
                  className='text-left p-3 rounded-2xl cursor-pointer transition-all hover:opacity-90'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                >
                  <p className='text-xs font-extrabold'>{sample.title}</p>
                  <p className='text-[11px] mt-0.5' style={{ color: 'var(--color-muted)' }}>
                    {sample.subtitle}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <div className='grid grid-cols-1 lg:grid-cols-3 gap-4'>
            <div>
              <label className='block text-xs font-bold mb-1.5'>Danh sách file trong gốc repo (mỗi dòng 1 file)</label>
              <textarea
                rows={9}
                value={filesText}
                onChange={(e) => setFilesText(e.target.value)}
                placeholder={'package.json\npnpm-lock.yaml\ntsconfig.json'}
                className='w-full px-3 py-2 rounded-xl text-xs font-mono'
                style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
              />
            </div>

            <div className='lg:col-span-2 space-y-2'>
              <div className='flex items-center justify-between gap-2'>
                <label className='text-xs font-bold'>Nội dung file manifest chính (không dán .env hay secret)</label>
                <input
                  type='text'
                  value={manifestName}
                  onChange={(e) => setManifestName(e.target.value)}
                  placeholder='package.json'
                  className='px-2.5 py-1 rounded-lg text-xs font-mono w-44'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                />
              </div>
              <textarea
                rows={8}
                value={manifestContent}
                onChange={(e) => setManifestContent(e.target.value)}
                placeholder='{"name": "my-app", "dependencies": { "express": "^5.0.0" }}'
                className='w-full px-3 py-2 rounded-xl text-xs font-mono'
                style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
              />
            </div>
          </div>

          <div className='flex justify-end'>
            <button
              type='button'
              disabled={isDetecting}
              onClick={() => void handleManualSubmit()}
              className='flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white cursor-pointer disabled:opacity-50'
              style={{
                background: 'var(--cta)',
                border: '2px solid var(--text)',
                boxShadow: '3px 3px 0 var(--text)'
              }}
            >
              {isDetecting ? 'Đang phân tích...' : 'Nhận diện Stack & Tiếp tục'}
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
