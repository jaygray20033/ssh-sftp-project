import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError, generatorService } from '@lib/api'
import type { AiProvider, EditableStackConfig, GeneratorOptions } from '@lib/types'

export function useGitHubOAuthStatus() {
  return useQuery({
    queryKey: ['generator', 'github-status'],
    queryFn: () => generatorService.getGitHubStatus()
  })
}

export function useAiGeneratorSettings() {
  return useQuery({
    queryKey: ['generator', 'ai-settings'],
    queryFn: () => generatorService.getAiSettings()
  })
}

export function useDetectManualMutation() {
  return useMutation({
    mutationFn: ({ files, contents }: { files: string[]; contents?: Record<string, string> }) =>
      generatorService.detectManual(files, contents),
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Không thể nhận diện stack từ manifest.')
    }
  })
}

export function useDetectFromProjectMutation() {
  return useMutation({
    mutationFn: (projectId: string) => generatorService.detectFromProject(projectId),
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Không thể quét thư mục dự án qua SFTP.')
    }
  })
}

export function useGeneratorPreviewMutation() {
  return useMutation({
    mutationFn: ({ stack, options }: { stack: EditableStackConfig; options: GeneratorOptions }) =>
      generatorService.preview(stack, options),
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Không thể sinh bản xem trước CI/CD.')
    }
  })
}

export function useWebhookPingMutation() {
  return useMutation({
    mutationFn: (projectId: string) => generatorService.pingWebhook(projectId),
    onSuccess: (res) => {
      if (res.ok) {
        toast.success(`Kiểm tra HMAC thành công (${res.outcome}) tại ${res.endpointPath}`)
      } else {
        toast.warning(`Phản hồi webhook: ${res.outcome}`)
      }
    },
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Kiểm tra Webhook thất bại.')
    }
  })
}

export function useUpdateAiSettingsMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: { enabled: boolean; provider: AiProvider; model?: string; apiKey?: string }) =>
      generatorService.updateAiSettings(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['generator', 'ai-settings'] })
      toast.success('Đã lưu cấu hình AI.')
    },
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Lưu cấu hình AI thất bại.')
    }
  })
}

export function useDeleteAiKeyMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => generatorService.deleteAiKey(),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['generator', 'ai-settings'] })
      toast.success('Đã xoá sạch API key AI khỏi hệ thống.')
    },
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Không thể xoá API key.')
    }
  })
}

export function usePrepareAiPayloadMutation() {
  return useMutation({
    mutationFn: generatorService.prepareAiPayload,
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Không thể chuẩn bị dữ liệu xem trước cho AI.')
    }
  })
}

export function useSuggestWithAiMutation() {
  return useMutation({
    mutationFn: generatorService.suggestWithAi,
    onSuccess: () => {
      toast.success('Đã nhận gợi ý từ AI và kiểm tra cú pháp YAML/Dockerfile hợp lệ!')
    },
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Gợi ý bằng AI thất bại.')
    }
  })
}

export function useRevokeGitHubMutation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => generatorService.revokeGitHub(),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['generator', 'github-status'] })
      toast.success('Đã thu hồi quyền GitHub và xoá sạch token đã lưu.')
    },
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Thu hồi token GitHub thất bại.')
    }
  })
}

export function useCheckGitHubConflictsMutation() {
  return useMutation({
    mutationFn: generatorService.checkGitHubConflicts,
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Không thể kiểm tra xung đột file trên GitHub.')
    }
  })
}

export function useCreateGitHubPrMutation() {
  return useMutation({
    mutationFn: generatorService.createGitHubPr,
    onSuccess: (res) => {
      toast.success(`Đã mở Pull Request #${res.prNumber} trên nhánh ${res.branchName}!`)
    },
    onError: (err: unknown) => {
      toast.error(err instanceof ApiError ? err.message : 'Tạo Pull Request thất bại.')
    }
  })
}
