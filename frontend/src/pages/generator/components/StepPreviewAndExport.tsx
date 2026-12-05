import { useState } from 'react'
import JSZip from 'jszip'
import { toast } from 'sonner'
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  FolderArchive,
  GitPullRequest,
  KeyRound,
  Link2Off,
  Radio,
  ShieldAlert
} from 'lucide-react'
import { ApiError, generatorService } from '@lib/api'
import type {
  GitHubConnectionStatus,
  GitHubFileConflict,
  GitHubPullRequestResult,
  RenderedGeneratorFile,
  RequiredCiSecret,
  WebhookSetupGuide
} from '@lib/types'

interface StepPreviewAndExportProps {
  files: RenderedGeneratorFile[]
  onUpdateFileContent: (path: string, content: string) => void
  requiredSecrets: RequiredCiSecret[]
  webhookGuide: WebhookSetupGuide | null
  aiNotes: string[]
  selectedProjectId: string
  defaultRepoSlug: string
  defaultBaseBranch: string
  githubStatus: GitHubConnectionStatus | undefined
  onPingWebhook: (projectId: string) => Promise<unknown>
  isPingingWebhook: boolean
  onRevokeGitHub: () => Promise<unknown>
  isRevokingGitHub: boolean
  onCheckConflicts: (payload: {
    repo: string
    baseBranch?: string
    files: Array<{ path: string; content: string }>
  }) => Promise<{ repo: string; baseBranch: string; conflicts: GitHubFileConflict[] }>
  onCreatePr: (payload: {
    repo: string
    baseBranch?: string
    branchName?: string
    title?: string
    body?: string
    files: Array<{ path: string; content: string }>
    overwritePaths: string[]
    skipPaths: string[]
  }) => Promise<GitHubPullRequestResult>
  isGitHubBusy: boolean
  onBack: () => void
}

export function StepPreviewAndExport({
  files,
  onUpdateFileContent,
  requiredSecrets,
  webhookGuide,
  aiNotes,
  selectedProjectId,
  defaultRepoSlug,
  defaultBaseBranch,
  githubStatus,
  onPingWebhook,
  isPingingWebhook,
  onRevokeGitHub,
  isRevokingGitHub,
  onCheckConflicts,
  onCreatePr,
  isGitHubBusy,
  onBack
}: StepPreviewAndExportProps) {
  const [activeIndex, setActiveIndex] = useState(0)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [downloadingZip, setDownloadingZip] = useState(false)

  // GitHub PR state (C06)
  const [privateRepoScope, setPrivateRepoScope] = useState(false)
  const [repoInput, setRepoInput] = useState(defaultRepoSlug)
  const [baseBranch, setBaseBranch] = useState(defaultBaseBranch || 'main')
  const [prTitle, setPrTitle] = useState('ci: cấu hình pipeline CI/CD từ ShellDeck')
  const [conflicts, setConflicts] = useState<GitHubFileConflict[] | null>(null)
  const [conflictDecisions, setConflictDecisions] = useState<Record<string, 'skip' | 'overwrite'>>({})
  const [createdPr, setCreatedPr] = useState<GitHubPullRequestResult | null>(null)

  const currentFile = files[activeIndex] ?? files[0]

  const copyText = async (text: string, key: string) => {
    await navigator.clipboard.writeText(text)
    setCopiedKey(key)
    toast.success('Đã sao chép vào clipboard.')
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500)
  }

  const downloadSingleFile = (file: RenderedGeneratorFile) => {
    const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = file.path.split('/').pop() ?? 'config.txt'
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  const downloadAllAsZip = async () => {
    setDownloadingZip(true)
    try {
      const zip = new JSZip()
      for (const file of files) {
        zip.file(file.path, file.content)
      }
      const blob = await zip.generateAsync({ type: 'blob' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'shelldeck-cicd-bundle.zip'
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      toast.success('Đã tải trọn bộ file CI/CD dạng ZIP.')
    } catch {
      toast.error('Không thể đóng gói file ZIP.')
    } finally {
      setDownloadingZip(false)
    }
  }

  const handleConnectGitHub = async () => {
    try {
      const { url } = await generatorService.getGitHubAuthorizeUrl(privateRepoScope)
      window.location.href = url
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Không thể khởi tạo kết nối GitHub OAuth.')
    }
  }

  const handleInspectAndSubmitPr = async () => {
    if (!repoInput.trim()) {
      toast.error('Vui lòng nhập repository dạng owner/repo.')
      return
    }

    const filePayload = files.map((f) => ({ path: f.path, content: f.content }))

    // Step 1: check conflicts first if not yet reviewed
    if (conflicts === null) {
      const check = await onCheckConflicts({
        repo: repoInput.trim(),
        baseBranch: baseBranch.trim() || undefined,
        files: filePayload
      })
      if (check.conflicts.length > 0) {
        setConflicts(check.conflicts)
        const defaults: Record<string, 'skip' | 'overwrite'> = {}
        for (const c of check.conflicts) {
          // Default to preserving existing files ("Không ghi đè file đã có")
          defaults[c.path] = 'skip'
        }
        setConflictDecisions(defaults)
        toast.info(
          `Phát hiện ${check.conflicts.length} file đã tồn tại trên repo. Vui lòng xem diff và chọn cách xử lý.`
        )
        return
      }
    }

    const overwritePaths: string[] = []
    const skipPaths: string[] = []
    for (const [pathKey, decision] of Object.entries(conflictDecisions)) {
      if (decision === 'overwrite') overwritePaths.push(pathKey)
      else skipPaths.push(pathKey)
    }

    const pr = await onCreatePr({
      repo: repoInput.trim(),
      baseBranch: baseBranch.trim() || undefined,
      branchName: 'shelldeck/ci-setup',
      title: prTitle.trim() || 'ci: configure CI/CD pipeline via ShellDeck',
      files: filePayload,
      overwritePaths,
      skipPaths
    })
    setCreatedPr(pr)
    setConflicts(null)
  }

  return (
    <div className='space-y-6'>
      {aiNotes.length > 0 && (
        <div
          className='rounded-2xl p-4 text-xs space-y-1'
          style={{ background: 'var(--color-surface)', border: '2px solid var(--primary)' }}
        >
          <p className='font-extrabold text-sm'>Ghi chú tối ưu từ AI (đã qua kiểm tra cú pháp YAML/Dockerfile):</p>
          <ul className='list-disc pl-5 space-y-0.5'>
            {aiNotes.map((note, idx) => (
              <li key={idx}>{note}</li>
            ))}
          </ul>
        </div>
      )}

      {/* File Preview Tabs & Actions */}
      <div
        className='rounded-3xl p-6 space-y-4'
        style={{
          background: 'var(--color-surface)',
          border: '2px solid var(--color-border)',
          boxShadow: 'var(--clay-shadow-md)'
        }}
      >
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <div>
            <h2 className='text-lg font-extrabold'>Xem trước bộ file sinh ra ({files.length} file)</h2>
            {currentFile && (
              <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
                {currentFile.description}
              </p>
            )}
          </div>

          <div className='flex flex-wrap items-center gap-2'>
            {currentFile && (
              <>
                <button
                  type='button'
                  onClick={() => void copyText(currentFile.content, `file:${currentFile.path}`)}
                  className='flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                >
                  {copiedKey === `file:${currentFile.path}` ? <Check size={14} /> : <Copy size={14} />}
                  Copy file
                </button>

                <button
                  type='button'
                  onClick={() => downloadSingleFile(currentFile)}
                  className='flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                >
                  <Download size={14} />
                  Tải file này
                </button>
              </>
            )}

            <button
              type='button'
              disabled={downloadingZip}
              onClick={() => void downloadAllAsZip()}
              className='flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50'
              style={{
                background: 'var(--cta)',
                border: '1.5px solid var(--text)',
                boxShadow: '2px 2px 0 var(--text)'
              }}
            >
              <FolderArchive size={14} />
              {downloadingZip ? 'Đang nén...' : 'Tải ZIP trọn bộ'}
            </button>
          </div>
        </div>

        {/* File Tabs */}
        <div className='flex flex-wrap gap-1.5'>
          {files.map((file, idx) => (
            <button
              key={file.path}
              type='button'
              onClick={() => setActiveIndex(idx)}
              className='px-3 py-1.5 rounded-xl text-xs font-mono font-bold cursor-pointer transition-all'
              style={
                idx === activeIndex
                  ? {
                      background: 'var(--primary)',
                      color: '#fff',
                      border: '1.5px solid var(--text)'
                    }
                  : { background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }
              }
            >
              {file.path}
            </button>
          ))}
        </div>

        {currentFile && (
          <textarea
            rows={18}
            value={currentFile.content}
            onChange={(e) => {
              onUpdateFileContent(currentFile.path, e.target.value)
              setConflicts(null)
            }}
            spellCheck={false}
            className='w-full p-4 rounded-2xl text-xs font-mono leading-relaxed'
            style={{ background: '#0f172a', color: '#f8fafc', border: '2px solid var(--text)' }}
          />
        )}
      </div>

      {/* Secrets Guide Table (C04) */}
      <div
        className='rounded-3xl p-6 space-y-3'
        style={{
          background: 'var(--color-surface)',
          border: '2px solid var(--color-border)',
          boxShadow: 'var(--clay-shadow-md)'
        }}
      >
        <h3 className='text-base font-extrabold flex items-center gap-2'>
          <KeyRound size={17} /> Danh sách Secrets cần thêm vào GitHub / GitLab
        </h3>
        <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
          File sinh ra chỉ chứa biến tham chiếu an toàn (placeholder), tuyệt đối không chứa giá trị bí mật thật.
        </p>

        <div className='overflow-x-auto'>
          <table className='w-full text-xs text-left border-collapse'>
            <thead>
              <tr style={{ borderBottom: '1.5px solid var(--color-border)' }}>
                <th className='py-2 pr-3 font-extrabold'>Tên biến Secret</th>
                <th className='py-2 pr-3 font-extrabold'>Placeholder trong file</th>
                <th className='py-2 pr-3 font-extrabold'>Ý nghĩa</th>
                <th className='py-2 text-right font-extrabold'>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {requiredSecrets.map((sec) => (
                <tr key={sec.name} style={{ borderBottom: '1px solid var(--color-border)' }}>
                  <td className='py-2.5 pr-3 font-mono font-bold'>{sec.name}</td>
                  <td className='py-2.5 pr-3 font-mono' style={{ color: 'var(--color-muted)' }}>
                    {sec.placeholder}
                  </td>
                  <td className='py-2.5 pr-3'>{sec.description}</td>
                  <td className='py-2.5 text-right'>
                    <button
                      type='button'
                      onClick={() => void copyText(sec.name, `sec:${sec.name}`)}
                      className='inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold cursor-pointer'
                      style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}
                    >
                      {copiedKey === `sec:${sec.name}` ? <Check size={12} /> : <Copy size={12} />}
                      Copy tên
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Step-by-step ShellDeck Webhook Guide (C05) */}
      {webhookGuide && (
        <div
          className='rounded-3xl p-6 space-y-4'
          style={{
            background: 'var(--color-surface)',
            border: '2px solid var(--color-border)',
            boxShadow: 'var(--clay-shadow-md)'
          }}
        >
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <div>
              <h3 className='text-base font-extrabold'>
                Hướng dẫn từng bước: CI xanh → Gọi ngược ShellDeck tự Deploy (HMAC-SHA256)
              </h3>
              <p className='text-xs font-mono mt-0.5' style={{ color: 'var(--color-muted)' }}>
                Endpoint: {webhookGuide.webhookEndpointTemplate}
              </p>
            </div>

            {selectedProjectId && (
              <button
                type='button'
                disabled={isPingingWebhook}
                onClick={() => void onPingWebhook(selectedProjectId)}
                className='flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50'
                style={{
                  background: 'var(--primary)',
                  border: '1.5px solid var(--text)',
                  boxShadow: '2px 2px 0 var(--text)'
                }}
              >
                <Radio size={14} />
                {isPingingWebhook ? 'Đang kiểm tra...' : 'Gửi thử Ping Webhook'}
              </button>
            )}
          </div>

          <ol className='list-decimal pl-5 space-y-1.5 text-xs leading-relaxed'>
            {webhookGuide.steps.map((stepText, i) => (
              <li key={i}>{stepText}</li>
            ))}
          </ol>
        </div>
      )}

      {/* Commit / Create Pull Request directly on GitHub (C06) */}
      <div
        className='rounded-3xl p-6 space-y-4'
        style={{
          background: 'var(--color-surface)',
          border: '2px solid var(--color-border)',
          boxShadow: 'var(--clay-shadow-md)'
        }}
      >
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <div>
            <h3 className='text-base font-extrabold flex items-center gap-2'>
              <GitPullRequest size={18} /> Tạo nhánh <code>shelldeck/ci-setup</code> & Mở Pull Request trên GitHub
            </h3>
            <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
              Dùng GitHub OAuth với phạm vi tối thiểu, mã hoá token trong DB; không tự ý ghi đè file đã có trên repo.
            </p>
          </div>

          {githubStatus?.connected ? (
            <div className='flex items-center gap-2 flex-wrap'>
              <span
                className='px-3 py-1.5 rounded-xl text-xs font-bold'
                style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
              >
                Đã kết nối: @{githubStatus.username} ({githubStatus.scopes ?? 'public_repo'})
              </span>
              <button
                type='button'
                disabled={isRevokingGitHub}
                onClick={() => void onRevokeGitHub()}
                className='flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer'
                style={{ color: 'var(--color-down)', border: '1.5px solid var(--color-border)' }}
              >
                <Link2Off size={13} />
                Thu hồi token
              </button>
            </div>
          ) : (
            <div className='flex items-center gap-3 flex-wrap'>
              <label className='flex items-center gap-1.5 text-xs font-semibold cursor-pointer'>
                <input
                  type='checkbox'
                  checked={privateRepoScope}
                  onChange={(e) => setPrivateRepoScope(e.target.checked)}
                />
                Cho phép repo Private (<code>repo</code>)
              </label>
              <button
                type='button'
                disabled={!githubStatus?.configured}
                onClick={() => void handleConnectGitHub()}
                className='px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50'
                style={{
                  background: 'var(--cta)',
                  border: '1.5px solid var(--text)',
                  boxShadow: '2px 2px 0 var(--text)'
                }}
              >
                {githubStatus?.configured ? 'Kết nối GitHub OAuth' : 'Chưa cấu hình GITHUB_CLIENT_ID'}
              </button>
            </div>
          )}
        </div>

        {githubStatus?.connected && (
          <div className='space-y-4 pt-2 border-t' style={{ borderColor: 'var(--color-border)' }}>
            <div className='grid grid-cols-1 sm:grid-cols-3 gap-3'>
              <div>
                <label className='block text-xs font-bold mb-1'>GitHub Repository (owner/repo)</label>
                <input
                  type='text'
                  value={repoInput}
                  onChange={(e) => {
                    setRepoInput(e.target.value)
                    setConflicts(null)
                  }}
                  placeholder='acme/my-web-app'
                  className='w-full px-3 py-2 rounded-xl text-xs font-mono'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                />
              </div>
              <div>
                <label className='block text-xs font-bold mb-1'>Nhánh đích (Base branch)</label>
                <input
                  type='text'
                  value={baseBranch}
                  onChange={(e) => {
                    setBaseBranch(e.target.value)
                    setConflicts(null)
                  }}
                  placeholder='main'
                  className='w-full px-3 py-2 rounded-xl text-xs font-mono'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                />
              </div>
              <div>
                <label className='block text-xs font-bold mb-1'>Tiêu đề Pull Request</label>
                <input
                  type='text'
                  value={prTitle}
                  onChange={(e) => setPrTitle(e.target.value)}
                  className='w-full px-3 py-2 rounded-xl text-xs'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                />
              </div>
            </div>

            {conflicts && conflicts.length > 0 && (
              <div
                className='rounded-2xl p-4 space-y-4'
                style={{ background: 'var(--color-bg)', border: '2px solid var(--cta)' }}
              >
                <div className='flex items-center gap-2 text-xs font-extrabold'>
                  <ShieldAlert size={16} />
                  Phát hiện {conflicts.length} file đã tồn tại trên nhánh <code>{baseBranch}</code>. Chọn cách xử lý cho
                  từng file:
                </div>

                {conflicts.map((conflict) => (
                  <div key={conflict.path} className='space-y-2'>
                    <div className='flex flex-wrap items-center justify-between gap-2'>
                      <span className='font-mono text-xs font-bold'>{conflict.path}</span>
                      <div className='flex items-center gap-3 text-xs font-bold'>
                        <label className='flex items-center gap-1 cursor-pointer'>
                          <input
                            type='radio'
                            name={`conflict-${conflict.path}`}
                            checked={(conflictDecisions[conflict.path] ?? 'skip') === 'skip'}
                            onChange={() => setConflictDecisions((prev) => ({ ...prev, [conflict.path]: 'skip' }))}
                          />
                          Giữ file cũ trên repo (Không ghi đè)
                        </label>
                        <label className='flex items-center gap-1 cursor-pointer'>
                          <input
                            type='radio'
                            name={`conflict-${conflict.path}`}
                            checked={conflictDecisions[conflict.path] === 'overwrite'}
                            onChange={() => setConflictDecisions((prev) => ({ ...prev, [conflict.path]: 'overwrite' }))}
                          />
                          Cập nhật theo file mới
                        </label>
                      </div>
                    </div>

                    <pre
                      className='p-3 rounded-xl text-[11px] font-mono overflow-x-auto max-h-48'
                      style={{ background: '#0f172a', color: '#e2e8f0' }}
                    >
                      {conflict.diff}
                    </pre>
                  </div>
                ))}
              </div>
            )}

            {createdPr && (
              <div
                className='rounded-2xl p-4 flex flex-wrap items-center justify-between gap-2 text-xs'
                style={{ background: 'rgba(16,185,129,0.1)', border: '1.5px solid var(--color-up)' }}
              >
                <div>
                  <p className='font-extrabold text-sm'>
                    Đã tạo PR #{createdPr.prNumber} trên nhánh <code>{createdPr.branchName}</code>!
                  </p>
                  <p style={{ color: 'var(--color-muted)' }}>
                    Đã commit: {createdPr.committedFiles.join(', ')}
                    {createdPr.skippedFiles.length > 0 && ` · Đã giữ nguyên: ${createdPr.skippedFiles.join(', ')}`}
                  </p>
                </div>
                <a
                  href={createdPr.prUrl}
                  target='_blank'
                  rel='noreferrer'
                  className='inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-bold text-white'
                  style={{ background: 'var(--cta)' }}
                >
                  Mở PR trên GitHub <ExternalLink size={13} />
                </a>
              </div>
            )}

            <div className='flex justify-end'>
              <button
                type='button'
                disabled={isGitHubBusy}
                onClick={() => void handleInspectAndSubmitPr()}
                className='flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50'
                style={{
                  background: 'var(--cta)',
                  border: '2px solid var(--text)',
                  boxShadow: '2px 2px 0 var(--text)'
                }}
              >
                <GitPullRequest size={15} />
                {isGitHubBusy
                  ? 'Đang xử lý với GitHub...'
                  : conflicts && conflicts.length > 0
                    ? 'Xác nhận lựa chọn & Mở Pull Request'
                    : 'Kiểm tra xung đột & Mở Pull Request'}
              </button>
            </div>
          </div>
        )}
      </div>

      <div>
        <button
          type='button'
          onClick={onBack}
          className='flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer'
          style={{ background: 'var(--color-surface)', border: '1.5px solid var(--color-border)' }}
        >
          <ArrowLeft size={15} /> Quay lại chỉnh cấu hình Stack & Tuỳ chọn
        </button>
      </div>
    </div>
  )
}
