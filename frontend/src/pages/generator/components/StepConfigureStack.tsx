import { useState } from 'react'
import { ArrowLeft, ArrowRight, Bot, Eye, KeyRound, ShieldCheck, Trash2 } from 'lucide-react'
import type {
  AiProvider,
  AiSettingsView,
  CiProvider,
  DeployTarget,
  EditableStackConfig,
  GeneratorOptions,
  PackageManager,
  StackFramework,
  StackLanguage
} from '@lib/types'
import { FRAMEWORK_OPTIONS, LANGUAGE_OPTIONS, PACKAGE_MANAGER_OPTIONS } from '../constants'

interface StepConfigureStackProps {
  stack: EditableStackConfig
  detectedFrom: string[]
  options: GeneratorOptions
  aiSettings: AiSettingsView | undefined
  onChangeStack: (next: EditableStackConfig) => void
  onChangeOptions: (next: GeneratorOptions) => void
  onBack: () => void
  onGenerateOffline: () => Promise<void>
  isGenerating: boolean
  onSaveAiSettings: (payload: {
    enabled: boolean
    provider: AiProvider
    model?: string
    apiKey?: string
  }) => Promise<unknown>
  onDeleteAiKey: () => Promise<unknown>
  onPreviewAiPayload: (promptHint: string) => Promise<Record<string, unknown>>
  onRunAiSuggest: (promptHint: string) => Promise<void>
  isAiBusy: boolean
}

export function StepConfigureStack({
  stack,
  detectedFrom,
  options,
  aiSettings,
  onChangeStack,
  onChangeOptions,
  onBack,
  onGenerateOffline,
  isGenerating,
  onSaveAiSettings,
  onDeleteAiKey,
  onPreviewAiPayload,
  onRunAiSuggest,
  isAiBusy
}: StepConfigureStackProps) {
  const [aiPanelOpen, setAiPanelOpen] = useState(false)
  const [aiProvider, setAiProvider] = useState<AiProvider>(aiSettings?.provider ?? 'openai')
  const [aiModel, setAiModel] = useState<string>(aiSettings?.model ?? '')
  const [aiKeyInput, setAiKeyInput] = useState<string>('')
  const [promptHint, setPromptHint] = useState<string>('')
  const [sanitizedPreview, setSanitizedPreview] = useState<string | null>(null)

  const aiEnabled = Boolean(aiSettings?.enabled)

  const handleToggleAi = async (nextEnabled: boolean) => {
    await onSaveAiSettings({
      enabled: nextEnabled,
      provider: aiProvider,
      model: aiModel || undefined,
      apiKey: aiKeyInput.trim() || undefined
    })
    setAiKeyInput('')
  }

  const handleInspectPayload = async () => {
    const payload = await onPreviewAiPayload(promptHint)
    setSanitizedPreview(JSON.stringify(payload, null, 2))
  }

  return (
    <div className='space-y-6'>
      {/* Editable Stack Card */}
      <div
        className='rounded-3xl p-6 space-y-4'
        style={{
          background: 'var(--color-surface)',
          border: '2px solid var(--color-border)',
          boxShadow: 'var(--clay-shadow-md)'
        }}
      >
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div>
            <h2 className='text-lg font-extrabold'>1. Xác nhận & hiệu chỉnh Stack</h2>
            <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
              Bạn có thể sửa lại bất kỳ thông số nào nếu dự án có cấu trúc riêng trước khi sinh file.
            </p>
          </div>
          {detectedFrom.length > 0 && (
            <span
              className='text-xs font-mono px-3 py-1 rounded-xl font-bold'
              style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
            >
              Nhận diện từ: {detectedFrom.join(', ')}
            </span>
          )}
        </div>

        <div className='grid grid-cols-1 sm:grid-cols-3 gap-4'>
          <div>
            <label className='block text-xs font-bold mb-1'>Ngôn ngữ</label>
            <select
              value={stack.language}
              onChange={(e) => onChangeStack({ ...stack, language: e.target.value as StackLanguage })}
              className='w-full px-3 py-2 rounded-xl text-xs font-semibold'
              style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className='block text-xs font-bold mb-1'>Framework</label>
            <select
              value={stack.framework}
              onChange={(e) => onChangeStack({ ...stack, framework: e.target.value as StackFramework })}
              className='w-full px-3 py-2 rounded-xl text-xs font-semibold'
              style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
            >
              {FRAMEWORK_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className='block text-xs font-bold mb-1'>Trình quản lý gói</label>
            <select
              value={stack.packageManager}
              onChange={(e) => onChangeStack({ ...stack, packageManager: e.target.value as PackageManager })}
              className='w-full px-3 py-2 rounded-xl text-xs font-semibold'
              style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
            >
              {PACKAGE_MANAGER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className='grid grid-cols-2 sm:grid-cols-5 gap-3'>
          <div>
            <label className='block text-xs font-bold mb-1'>Node version</label>
            <input
              type='text'
              value={stack.nodeVersion}
              onChange={(e) => onChangeStack({ ...stack, nodeVersion: e.target.value })}
              className='w-full px-3 py-2 rounded-xl text-xs font-mono'
              style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
            />
          </div>
          <div>
            <label className='block text-xs font-bold mb-1'>PHP version</label>
            <input
              type='text'
              value={stack.phpVersion}
              onChange={(e) => onChangeStack({ ...stack, phpVersion: e.target.value })}
              className='w-full px-3 py-2 rounded-xl text-xs font-mono'
              style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
            />
          </div>
          <div>
            <label className='block text-xs font-bold mb-1'>Python version</label>
            <input
              type='text'
              value={stack.pythonVersion}
              onChange={(e) => onChangeStack({ ...stack, pythonVersion: e.target.value })}
              className='w-full px-3 py-2 rounded-xl text-xs font-mono'
              style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
            />
          </div>
          <div>
            <label className='block text-xs font-bold mb-1'>Cổng ứng dụng</label>
            <input
              type='number'
              min={1}
              max={65535}
              value={stack.appPort}
              onChange={(e) => onChangeStack({ ...stack, appPort: Number(e.target.value) || 8080 })}
              className='w-full px-3 py-2 rounded-xl text-xs font-mono'
              style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
            />
          </div>
          <div>
            <label className='block text-xs font-bold mb-1'>Thư mục output</label>
            <input
              type='text'
              value={stack.buildOutputDir ?? ''}
              onChange={(e) => onChangeStack({ ...stack, buildOutputDir: e.target.value || null })}
              placeholder='dist / .next / public'
              className='w-full px-3 py-2 rounded-xl text-xs font-mono'
              style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
            />
          </div>
        </div>

        <div className='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3'>
          <div>
            <label className='block text-xs font-bold mb-1'>Lệnh cài đặt (Install)</label>
            <input
              type='text'
              value={stack.installCommand ?? ''}
              onChange={(e) => onChangeStack({ ...stack, installCommand: e.target.value || null })}
              placeholder='pnpm install --frozen-lockfile'
              className='w-full px-3 py-2 rounded-xl text-xs font-mono'
              style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
            />
          </div>
          <div>
            <label className='block text-xs font-bold mb-1'>Lệnh kiểm tra mã (Lint)</label>
            <input
              type='text'
              value={stack.lintCommand ?? ''}
              onChange={(e) => onChangeStack({ ...stack, lintCommand: e.target.value || null })}
              placeholder='pnpm run lint'
              className='w-full px-3 py-2 rounded-xl text-xs font-mono'
              style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
            />
          </div>
          <div>
            <label className='block text-xs font-bold mb-1'>Lệnh kiểm thử (Test)</label>
            <input
              type='text'
              value={stack.testCommand ?? ''}
              onChange={(e) => onChangeStack({ ...stack, testCommand: e.target.value || null })}
              placeholder='pnpm run test'
              className='w-full px-3 py-2 rounded-xl text-xs font-mono'
              style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
            />
          </div>
          <div>
            <label className='block text-xs font-bold mb-1'>Lệnh đóng gói (Build)</label>
            <input
              type='text'
              value={stack.buildCommand ?? ''}
              onChange={(e) => onChangeStack({ ...stack, buildCommand: e.target.value || null })}
              placeholder='pnpm run build'
              className='w-full px-3 py-2 rounded-xl text-xs font-mono'
              style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
            />
          </div>
          <div className='sm:col-span-2'>
            <label className='block text-xs font-bold mb-1'>Lệnh khởi chạy (Start)</label>
            <input
              type='text'
              value={stack.startCommand ?? ''}
              onChange={(e) => onChangeStack({ ...stack, startCommand: e.target.value || null })}
              placeholder='node dist/index.js'
              className='w-full px-3 py-2 rounded-xl text-xs font-mono'
              style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
            />
          </div>
        </div>
      </div>

      {/* Pipeline & Deployment Options Card */}
      <div
        className='rounded-3xl p-6 space-y-4'
        style={{
          background: 'var(--color-surface)',
          border: '2px solid var(--color-border)',
          boxShadow: 'var(--clay-shadow-md)'
        }}
      >
        <h2 className='text-lg font-extrabold'>2. Tuỳ chọn Pipeline & Kiểu triển khai</h2>

        <div className='grid grid-cols-1 sm:grid-cols-2 gap-4'>
          <div>
            <label className='block text-xs font-bold mb-1.5'>Nền tảng CI/CD</label>
            <div className='grid grid-cols-2 gap-2'>
              {(
                [
                  { id: 'github', label: 'GitHub Actions' },
                  { id: 'gitlab', label: 'GitLab CI' }
                ] as Array<{ id: CiProvider; label: string }>
              ).map((item) => (
                <button
                  key={item.id}
                  type='button'
                  onClick={() => onChangeOptions({ ...options, provider: item.id })}
                  className='px-3 py-2.5 rounded-xl text-xs font-bold cursor-pointer'
                  style={
                    options.provider === item.id
                      ? {
                          background: 'var(--cta)',
                          color: '#fff',
                          border: '2px solid var(--text)',
                          boxShadow: '2px 2px 0 var(--text)'
                        }
                      : { background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }
                  }
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className='block text-xs font-bold mb-1.5'>Kiểu triển khai (Deploy)</label>
            <div className='grid grid-cols-1 sm:grid-cols-2 gap-2'>
              {(
                [
                  { id: 'shelldeck-webhook', label: 'Webhook ShellDeck (HMAC · Khuyên dùng)' },
                  { id: 'ssh', label: 'SSH trực tiếp từ CI' }
                ] as Array<{ id: DeployTarget; label: string }>
              ).map((item) => (
                <button
                  key={item.id}
                  type='button'
                  onClick={() => onChangeOptions({ ...options, deployTarget: item.id })}
                  className='px-3 py-2.5 rounded-xl text-xs font-bold cursor-pointer'
                  style={
                    options.deployTarget === item.id
                      ? {
                          background: 'var(--cta)',
                          color: '#fff',
                          border: '2px solid var(--text)',
                          boxShadow: '2px 2px 0 var(--text)'
                        }
                      : { background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }
                  }
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className='grid grid-cols-1 sm:grid-cols-3 gap-3'>
          <div>
            <label className='block text-xs font-bold mb-1'>Nhánh chính (Branch)</label>
            <input
              type='text'
              value={options.branch}
              onChange={(e) => onChangeOptions({ ...options, branch: e.target.value })}
              className='w-full px-3 py-2 rounded-xl text-xs font-mono'
              style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
            />
          </div>
          <div>
            <label className='block text-xs font-bold mb-1'>Tên miền HTTPS (Nginx)</label>
            <input
              type='text'
              value={options.domain}
              onChange={(e) => onChangeOptions({ ...options, domain: e.target.value })}
              className='w-full px-3 py-2 rounded-xl text-xs font-mono'
              style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
            />
          </div>
          <div>
            <label className='block text-xs font-bold mb-1'>Đường dẫn deploy trên máy chủ</label>
            <input
              type='text'
              value={options.deployPath}
              onChange={(e) => onChangeOptions({ ...options, deployPath: e.target.value })}
              className='w-full px-3 py-2 rounded-xl text-xs font-mono'
              style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
            />
          </div>
        </div>

        <div className='grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1 text-xs font-semibold'>
          <label className='flex items-center gap-2 cursor-pointer'>
            <input
              type='checkbox'
              checked={options.enableCache}
              onChange={(e) => onChangeOptions({ ...options, enableCache: e.target.checked })}
            />
            Bật cache dependencies
          </label>
          <label className='flex items-center gap-2 cursor-pointer'>
            <input
              type='checkbox'
              checked={options.enableLint}
              onChange={(e) => onChangeOptions({ ...options, enableLint: e.target.checked })}
            />
            Chạy bước Lint
          </label>
          <label className='flex items-center gap-2 cursor-pointer'>
            <input
              type='checkbox'
              checked={options.enableTests}
              onChange={(e) => onChangeOptions({ ...options, enableTests: e.target.checked })}
            />
            Chạy bước Test
          </label>
          <label className='flex items-center gap-2 cursor-pointer'>
            <input
              type='checkbox'
              checked={options.includeDockerfile}
              onChange={(e) => onChangeOptions({ ...options, includeDockerfile: e.target.checked })}
            />
            Sinh Dockerfile (multi-stage)
          </label>
          <label className='flex items-center gap-2 cursor-pointer'>
            <input
              type='checkbox'
              checked={options.includeDockerCompose}
              onChange={(e) => onChangeOptions({ ...options, includeDockerCompose: e.target.checked })}
            />
            Sinh docker-compose.yml
          </label>
          <label className='flex items-center gap-2 cursor-pointer'>
            <input
              type='checkbox'
              checked={options.includeNginx}
              onChange={(e) => onChangeOptions({ ...options, includeNginx: e.target.checked })}
            />
            Sinh cấu hình Nginx + HTTPS
          </label>
          <label className='flex items-center gap-2 cursor-pointer'>
            <input
              type='checkbox'
              checked={options.includePm2}
              onChange={(e) => onChangeOptions({ ...options, includePm2: e.target.checked })}
            />
            Sinh ecosystem.config.cjs (PM2)
          </label>
        </div>
      </div>

      {/* Optional BYOK AI Section (C07) */}
      <div
        className='rounded-3xl p-5 space-y-4'
        style={{
          background: 'var(--color-surface)',
          border: '2px solid var(--color-border)'
        }}
      >
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div className='flex items-center gap-2.5'>
            <Bot size={18} />
            <div>
              <p className='text-sm font-extrabold'>
                Gợi ý bằng AI (Tuỳ chọn · Tự mang API key) —{' '}
                <span style={{ color: aiEnabled ? 'var(--color-up)' : 'var(--color-muted)' }}>
                  {aiEnabled ? 'Đang bật' : 'Mặc định tắt (Offline 100%)'}
                </span>
              </p>
              <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
                Khi tắt, không có bất kỳ request nào gửi ra ngoài. Khi bật, chỉ gửi manifest đã lược bỏ bí mật.
              </p>
            </div>
          </div>

          <button
            type='button'
            onClick={() => setAiPanelOpen((v) => !v)}
            className='px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer'
            style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
          >
            {aiPanelOpen ? 'Thu gọn' : 'Mở cấu hình AI'}
          </button>
        </div>

        {aiPanelOpen && (
          <div className='space-y-4 pt-2 border-t' style={{ borderColor: 'var(--color-border)' }}>
            <div className='grid grid-cols-1 sm:grid-cols-3 gap-3'>
              <div>
                <label className='block text-xs font-bold mb-1'>Nhà cung cấp</label>
                <select
                  value={aiProvider}
                  onChange={(e) => setAiProvider(e.target.value as AiProvider)}
                  className='w-full px-3 py-2 rounded-xl text-xs font-semibold'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                >
                  <option value='openai'>OpenAI</option>
                  <option value='gemini'>Google Gemini</option>
                </select>
              </div>

              <div>
                <label className='block text-xs font-bold mb-1'>Model (để trống = mặc định)</label>
                <input
                  type='text'
                  value={aiModel}
                  onChange={(e) => setAiModel(e.target.value)}
                  placeholder={aiProvider === 'gemini' ? 'gemini-2.0-flash' : 'gpt-4o-mini'}
                  className='w-full px-3 py-2 rounded-xl text-xs font-mono'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                />
              </div>

              <div>
                <label className='block text-xs font-bold mb-1 flex items-center gap-1'>
                  <KeyRound size={12} /> API Key {aiSettings?.hasApiKey && '(đã lưu mã hoá — để trống để giữ nguyên)'}
                </label>
                <input
                  type='password'
                  value={aiKeyInput}
                  onChange={(e) => setAiKeyInput(e.target.value)}
                  placeholder={aiSettings?.hasApiKey ? '••••••••••••••••' : 'Dán API key cá nhân...'}
                  className='w-full px-3 py-2 rounded-xl text-xs font-mono'
                  style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                />
              </div>
            </div>

            <div className='flex flex-wrap items-center gap-2'>
              <button
                type='button'
                disabled={isAiBusy}
                onClick={() => void handleToggleAi(!aiEnabled)}
                className='px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50'
                style={{
                  background: aiEnabled ? 'var(--color-bg)' : 'var(--primary)',
                  color: aiEnabled ? 'var(--color-text)' : '#fff',
                  border: '1.5px solid var(--text)'
                }}
              >
                {aiEnabled ? 'Tắt gợi ý AI' : 'Lưu API Key & Bật AI'}
              </button>

              {aiSettings?.hasApiKey && (
                <>
                  <button
                    type='button'
                    disabled={isAiBusy}
                    onClick={() => void handleToggleAi(aiEnabled)}
                    className='px-3 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50'
                    style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                  >
                    Cập nhật Key / Model
                  </button>
                  <button
                    type='button'
                    disabled={isAiBusy}
                    onClick={() => void onDeleteAiKey()}
                    className='flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50'
                    style={{ color: 'var(--color-down)', border: '1.5px solid var(--color-border)' }}
                  >
                    <Trash2 size={13} /> Xoá API Key
                  </button>
                </>
              )}
            </div>

            {aiEnabled && (
              <div className='space-y-3 pt-2'>
                <div>
                  <label className='block text-xs font-bold mb-1'>Ghi chú yêu cầu thêm cho AI (tuỳ chọn)</label>
                  <input
                    type='text'
                    value={promptHint}
                    onChange={(e) => setPromptHint(e.target.value)}
                    placeholder='Ví dụ: Chạy migration trước khi khởi động, giới hạn bộ nhớ container 512MB...'
                    className='w-full px-3 py-2 rounded-xl text-xs'
                    style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                  />
                </div>

                <div className='flex flex-wrap items-center gap-2'>
                  <button
                    type='button'
                    disabled={isAiBusy}
                    onClick={() => void handleInspectPayload()}
                    className='flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer'
                    style={{ background: 'var(--color-bg)', border: '1.5px solid var(--color-border)' }}
                  >
                    <Eye size={14} /> Xem chính xác dữ liệu sẽ gửi
                  </button>

                  <button
                    type='button'
                    disabled={isAiBusy}
                    onClick={() => void onRunAiSuggest(promptHint)}
                    className='flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-50'
                    style={{
                      background: 'var(--primary)',
                      border: '1.5px solid var(--text)',
                      boxShadow: '2px 2px 0 var(--text)'
                    }}
                  >
                    <ShieldCheck size={14} />
                    {isAiBusy ? 'Đang sinh & kiểm tra YAML...' : 'Gửi tới AI & Kiểm tra cú pháp'}
                  </button>
                </div>

                {sanitizedPreview && (
                  <div className='space-y-1'>
                    <p className='text-xs font-bold'>
                      Dữ liệu chính xác sẽ gửi tới AI (đã loại bỏ hoàn toàn <code>.env</code> và secret):
                    </p>
                    <pre
                      className='p-3 rounded-2xl text-[11px] font-mono overflow-x-auto max-h-52'
                      style={{ background: '#0f172a', color: '#e2e8f0' }}
                    >
                      {sanitizedPreview}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Navigation Footer */}
      <div className='flex items-center justify-between gap-3'>
        <button
          type='button'
          onClick={onBack}
          className='flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer'
          style={{ background: 'var(--color-surface)', border: '1.5px solid var(--color-border)' }}
        >
          <ArrowLeft size={15} /> Quay lại bước 1
        </button>

        <button
          type='button'
          disabled={isGenerating}
          onClick={() => void onGenerateOffline()}
          className='flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold text-white cursor-pointer disabled:opacity-50'
          style={{
            background: 'var(--cta)',
            border: '2px solid var(--text)',
            boxShadow: '3px 3px 0 var(--text)'
          }}
        >
          {isGenerating ? 'Đang render mẫu...' : 'Sinh bộ file CI/CD (Template chuẩn)'}
          <ArrowRight size={16} />
        </button>
      </div>
    </div>
  )
}
