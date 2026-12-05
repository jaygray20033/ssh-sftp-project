import { http } from '../axios'
import type {
  AiProvider,
  AiSettingsView,
  AiSuggestionResult,
  DetectStackResponse,
  EditableStackConfig,
  GeneratorOptions,
  GeneratorPreviewResult,
  GitHubConflictCheckResult,
  GitHubConnectionStatus,
  GitHubPullRequestResult
} from '../types'

export const generatorService = {
  detectManual: async (files: string[], contents?: Record<string, string>): Promise<DetectStackResponse> => {
    const { data } = await http.post<DetectStackResponse>('/generator/detect', {
      mode: 'manual',
      files,
      contents
    })
    return data
  },

  detectFromProject: async (projectId: string): Promise<DetectStackResponse> => {
    const { data } = await http.post<DetectStackResponse>('/generator/detect', {
      mode: 'project',
      projectId
    })
    return data
  },

  preview: async (stack: EditableStackConfig, options: GeneratorOptions): Promise<GeneratorPreviewResult> => {
    const { data } = await http.post<GeneratorPreviewResult>('/generator/preview', {
      stack,
      options
    })
    return data
  },

  pingWebhook: async (projectId: string): Promise<{ ok: boolean; outcome: string; endpointPath: string }> => {
    const { data } = await http.post<{ ok: boolean; outcome: string; endpointPath: string }>(
      '/generator/webhook-ping',
      { projectId }
    )
    return data
  },

  getGitHubStatus: async (): Promise<GitHubConnectionStatus> => {
    const { data } = await http.get<GitHubConnectionStatus>('/generator/github/status')
    return data
  },

  getGitHubAuthorizeUrl: async (privateRepos = false): Promise<{ url: string }> => {
    const { data } = await http.get<{ url: string }>(`/generator/github/authorize?privateRepos=${String(privateRepos)}`)
    return data
  },

  completeGitHubCallback: async (code: string, state: string): Promise<GitHubConnectionStatus> => {
    const { data } = await http.post<GitHubConnectionStatus>('/generator/github/callback', { code, state })
    return data
  },

  revokeGitHub: async (): Promise<{ revoked: boolean }> => {
    const { data } = await http.delete<{ revoked: boolean }>('/generator/github')
    return data
  },

  checkGitHubConflicts: async (payload: {
    repo: string
    baseBranch?: string
    files: Array<{ path: string; content: string }>
  }): Promise<GitHubConflictCheckResult> => {
    const { data } = await http.post<GitHubConflictCheckResult>('/generator/github/check-conflicts', payload)
    return data
  },

  createGitHubPr: async (payload: {
    repo: string
    baseBranch?: string
    branchName?: string
    title?: string
    body?: string
    files: Array<{ path: string; content: string }>
    overwritePaths: string[]
    skipPaths: string[]
  }): Promise<GitHubPullRequestResult> => {
    const { data } = await http.post<GitHubPullRequestResult>('/generator/github/create-pr', payload)
    return data
  },

  getAiSettings: async (): Promise<AiSettingsView> => {
    const { data } = await http.get<AiSettingsView>('/generator/ai/settings')
    return data
  },

  updateAiSettings: async (payload: {
    enabled: boolean
    provider: AiProvider
    model?: string
    apiKey?: string
  }): Promise<AiSettingsView> => {
    const { data } = await http.put<AiSettingsView>('/generator/ai/settings', payload)
    return data
  },

  deleteAiKey: async (): Promise<AiSettingsView> => {
    const { data } = await http.delete<AiSettingsView>('/generator/ai/key')
    return data
  },

  prepareAiPayload: async (payload: {
    stack: EditableStackConfig
    options: GeneratorOptions
    files: string[]
    contents?: Record<string, string>
    promptHint?: string
  }): Promise<{ payload: Record<string, unknown> }> => {
    const { data } = await http.post<{ payload: Record<string, unknown> }>('/generator/ai/prepare', payload)
    return data
  },

  suggestWithAi: async (payload: {
    stack: EditableStackConfig
    options: GeneratorOptions
    files: string[]
    contents?: Record<string, string>
    promptHint?: string
  }): Promise<AiSuggestionResult> => {
    const { data } = await http.post<AiSuggestionResult>('/generator/ai/suggest', payload)
    return data
  }
}
