import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Wand2 } from 'lucide-react'
import { ApiError, generatorService } from '@lib/api'
import type {
  DetectStackResponse,
  EditableStackConfig,
  GeneratorOptions,
  RenderedGeneratorFile,
  RequiredCiSecret,
  WebhookSetupGuide
} from '@lib/types'
import { useProjects } from '@pages/projects/hooks'
import { DEFAULT_EDITABLE_STACK, DEFAULT_GENERATOR_OPTIONS, extractGitHubRepoFromUrl } from './constants'
import {
  useAiGeneratorSettings,
  useCheckGitHubConflictsMutation,
  useCreateGitHubPrMutation,
  useDeleteAiKeyMutation,
  useDetectFromProjectMutation,
  useDetectManualMutation,
  useGeneratorPreviewMutation,
  useGitHubOAuthStatus,
  usePrepareAiPayloadMutation,
  useRevokeGitHubMutation,
  useSuggestWithAiMutation,
  useUpdateAiSettingsMutation,
  useWebhookPingMutation
} from './hooks'
import { StepSourceSelect } from './components/StepSourceSelect'
import { StepConfigureStack } from './components/StepConfigureStack'
import { StepPreviewAndExport } from './components/StepPreviewAndExport'

export default function GeneratorPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const qc = useQueryClient()

  const initialProjectId = searchParams.get('projectId') ?? ''
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [selectedProjectId, setSelectedProjectId] = useState<string>(initialProjectId)

  const [stack, setStack] = useState<EditableStackConfig>(DEFAULT_EDITABLE_STACK)
  const [detectedFrom, setDetectedFrom] = useState<string[]>([])
  const [options, setOptions] = useState<GeneratorOptions>({
    ...DEFAULT_GENERATOR_OPTIONS,
    projectId: initialProjectId || undefined
  })

  // Keep raw manual manifest around (redacted on backend) if the user opts into BYOK AI
  const [rawFilesList, setRawFilesList] = useState<string[]>([])
  const [rawContents, setRawContents] = useState<Record<string, string>>({})

  // Step 3 state
  const [renderedFiles, setRenderedFiles] = useState<RenderedGeneratorFile[]>([])
  const [requiredSecrets, setRequiredSecrets] = useState<RequiredCiSecret[]>([])
  const [webhookGuide, setWebhookGuide] = useState<WebhookSetupGuide | null>(null)
  const [aiNotes, setAiNotes] = useState<string[]>([])

  const { data: projectsData } = useProjects()
  const projects = useMemo(() => projectsData?.entries ?? [], [projectsData])

  const { data: githubStatus } = useGitHubOAuthStatus()
  const { data: aiSettings } = useAiGeneratorSettings()

  const detectManualMut = useDetectManualMutation()
  const detectProjectMut = useDetectFromProjectMutation()
  const previewMut = useGeneratorPreviewMutation()
  const webhookPingMut = useWebhookPingMutation()

  const updateAiMut = useUpdateAiSettingsMutation()
  const deleteAiKeyMut = useDeleteAiKeyMutation()
  const prepareAiMut = usePrepareAiPayloadMutation()
  const suggestAiMut = useSuggestWithAiMutation()

  const revokeGitHubMut = useRevokeGitHubMutation()
  const checkConflictsMut = useCheckGitHubConflictsMutation()
  const createPrMut = useCreateGitHubPrMutation()

  // Handle GitHub OAuth callback (?code=...&state=...) when redirected back to /generator
  const oauthHandledRef = useRef(false)
  useEffect(() => {
    const code = searchParams.get('code')
    const state = searchParams.get('state')
    if (!code || !state || oauthHandledRef.current) return
    oauthHandledRef.current = true

    generatorService
      .completeGitHubCallback(code, state)
      .then((res) => {
        toast.success(`Đã kết nối tài khoản GitHub @${res.username ?? ''}!`)
        void qc.invalidateQueries({ queryKey: ['generator', 'github-status'] })
      })
      .catch((err: unknown) => {
        toast.error(err instanceof ApiError ? err.message : 'Kết nối GitHub OAuth thất bại.')
      })
      .finally(() => {
        const next = new URLSearchParams(searchParams)
        next.delete('code')
        next.delete('state')
        setSearchParams(next, { replace: true })
      })
  }, [qc, searchParams, setSearchParams])

  const applyDetectedResponse = (res: DetectStackResponse) => {
    setStack({
      language: res.stack.language,
      framework: res.stack.framework,
      packageManager: res.stack.packageManager,
      nodeVersion: res.stack.nodeVersion,
      phpVersion: res.stack.phpVersion,
      pythonVersion: res.stack.pythonVersion,
      installCommand: res.stack.installCommand,
      buildCommand: res.stack.buildCommand,
      testCommand: res.stack.testCommand,
      lintCommand: res.stack.lintCommand,
      startCommand: res.stack.startCommand,
      appPort: res.stack.appPort,
      buildOutputDir: res.stack.buildOutputDir,
      hasDocker: res.stack.hasDocker,
      hasDockerCompose: res.stack.hasDockerCompose
    })
    setDetectedFrom(res.stack.detectedFrom)

    if (res.projectSummary) {
      setOptions((prev) => ({
        ...prev,
        branch: res.projectSummary!.branch || prev.branch,
        deployPath: res.projectSummary!.deployPath || prev.deployPath,
        appName: res.projectSummary!.name,
        projectId: res.projectSummary!.id
      }))
    }
    setStep(2)
  }

  const handleDetectProject = async (projectId: string) => {
    setRawFilesList([])
    setRawContents({})
    const res = await detectProjectMut.mutateAsync(projectId)
    applyDetectedResponse(res)
    return res
  }

  const handleDetectManual = async (files: string[], contents: Record<string, string>) => {
    setRawFilesList(files)
    setRawContents(contents)
    const res = await detectManualMut.mutateAsync({ files, contents })
    applyDetectedResponse(res)
    return res
  }

  const handleGenerateOffline = async () => {
    const res = await previewMut.mutateAsync({ stack, options })
    setRenderedFiles(res.files)
    setRequiredSecrets(res.requiredSecrets)
    setWebhookGuide(res.webhookGuide)
    setAiNotes([])
    setStep(3)
  }

  const handleRunAiSuggest = async (promptHint: string) => {
    // Render baseline secrets & webhook guide alongside AI-optimized files
    const basePreview = await previewMut.mutateAsync({ stack, options })
    const aiRes = await suggestAiMut.mutateAsync({
      stack,
      options,
      files: rawFilesList,
      contents: Object.keys(rawContents).length > 0 ? rawContents : undefined,
      promptHint: promptHint.trim() || undefined
    })
    setRenderedFiles(aiRes.files)
    setRequiredSecrets(basePreview.requiredSecrets)
    setWebhookGuide(basePreview.webhookGuide)
    setAiNotes(aiRes.notes)
    setStep(3)
  }

  const activeProject = projects.find((p) => p.id === selectedProjectId)
  const defaultRepoSlug = extractGitHubRepoFromUrl(activeProject?.repoUrl)

  const stepsMeta = [
    { num: 1 as const, label: '1. Chọn nguồn dự án' },
    { num: 2 as const, label: '2. Xác nhận Stack & Tuỳ chọn' },
    { num: 3 as const, label: '3. Xem trước, Tải ZIP & Tạo PR' }
  ]

  return (
    <div className='space-y-6'>
      {/* Page Header */}
      <div className='flex flex-col sm:flex-row sm:items-center justify-between gap-4'>
        <div className='flex items-center gap-3'>
          <div
            className='w-11 h-11 rounded-2xl flex items-center justify-center text-white shrink-0'
            style={{
              background: 'var(--cta)',
              border: '2px solid var(--text)',
              boxShadow: '3px 3px 0 var(--text)'
            }}
          >
            <Wand2 size={20} />
          </div>
          <div>
            <h1 className='text-2xl font-extrabold tracking-tight'>Tự sinh CI/CD & Hạ tầng</h1>
            <p className='text-xs' style={{ color: 'var(--color-muted)' }}>
              Nhận diện stack tự động, sinh GitHub Actions / GitLab CI, Dockerfile, Compose, Nginx, PM2 và mở PR
            </p>
          </div>
        </div>
      </div>

      {/* 3-Step Indicator */}
      <div className='grid grid-cols-1 sm:grid-cols-3 gap-2.5'>
        {stepsMeta.map((item) => {
          const isCurrent = step === item.num
          const isDone = step > item.num
          return (
            <button
              key={item.num}
              type='button'
              disabled={item.num === 3 && renderedFiles.length === 0}
              onClick={() => setStep(item.num)}
              className='px-4 py-3 rounded-2xl text-left text-xs font-extrabold cursor-pointer disabled:opacity-40 transition-all'
              style={
                isCurrent
                  ? {
                      background: 'var(--cta)',
                      color: '#fff',
                      border: '2px solid var(--text)',
                      boxShadow: '3px 3px 0 var(--text)'
                    }
                  : isDone
                    ? {
                        background: 'var(--color-surface)',
                        border: '2px solid var(--primary)'
                      }
                    : {
                        background: 'var(--color-surface)',
                        border: '1.5px solid var(--color-border)',
                        color: 'var(--color-muted)'
                      }
              }
            >
              {item.label}
            </button>
          )
        })}
      </div>

      {step === 1 && (
        <StepSourceSelect
          projects={projects}
          selectedProjectId={selectedProjectId}
          onSelectProjectId={(id) => {
            setSelectedProjectId(id)
            setOptions((prev) => ({ ...prev, projectId: id || undefined }))
          }}
          onDetectProject={handleDetectProject}
          onDetectManual={handleDetectManual}
          isDetecting={detectManualMut.isPending || detectProjectMut.isPending}
        />
      )}

      {step === 2 && (
        <StepConfigureStack
          stack={stack}
          detectedFrom={detectedFrom}
          options={options}
          aiSettings={aiSettings}
          onChangeStack={setStack}
          onChangeOptions={setOptions}
          onBack={() => setStep(1)}
          onGenerateOffline={handleGenerateOffline}
          isGenerating={previewMut.isPending && !suggestAiMut.isPending}
          onSaveAiSettings={(payload) => updateAiMut.mutateAsync(payload)}
          onDeleteAiKey={() => deleteAiKeyMut.mutateAsync()}
          onPreviewAiPayload={async (promptHint) => {
            const res = await prepareAiMut.mutateAsync({
              stack,
              options,
              files: rawFilesList,
              contents: Object.keys(rawContents).length > 0 ? rawContents : undefined,
              promptHint: promptHint.trim() || undefined
            })
            return res.payload
          }}
          onRunAiSuggest={handleRunAiSuggest}
          isAiBusy={
            updateAiMut.isPending || deleteAiKeyMut.isPending || prepareAiMut.isPending || suggestAiMut.isPending
          }
        />
      )}

      {step === 3 && (
        <StepPreviewAndExport
          files={renderedFiles}
          onUpdateFileContent={(filePath, content) =>
            setRenderedFiles((prev) => prev.map((f) => (f.path === filePath ? { ...f, content } : f)))
          }
          requiredSecrets={requiredSecrets}
          webhookGuide={webhookGuide}
          aiNotes={aiNotes}
          selectedProjectId={selectedProjectId}
          defaultRepoSlug={defaultRepoSlug}
          defaultBaseBranch={options.branch}
          githubStatus={githubStatus}
          onPingWebhook={(pid) => webhookPingMut.mutateAsync(pid)}
          isPingingWebhook={webhookPingMut.isPending}
          onRevokeGitHub={() => revokeGitHubMut.mutateAsync()}
          isRevokingGitHub={revokeGitHubMut.isPending}
          onCheckConflicts={(payload) => checkConflictsMut.mutateAsync(payload)}
          onCreatePr={(payload) => createPrMut.mutateAsync(payload)}
          isGitHubBusy={checkConflictsMut.isPending || createPrMut.isPending}
          onBack={() => setStep(2)}
        />
      )}
    </div>
  )
}
