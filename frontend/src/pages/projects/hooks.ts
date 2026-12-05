import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { hostsService } from '@lib/services/hosts.service'
import { projectsService } from '@lib/services/projects.service'
import type { CreateProjectRequest, UpdateProjectRequest } from '@lib/types'

export function useProjectPresets() {
  return useQuery({
    queryKey: ['project-presets'],
    queryFn: () => projectsService.getProjectPresets(),
    staleTime: 5 * 60_000
  })
}

export function useProjects(search?: string) {
  return useQuery({
    queryKey: ['projects', search ?? ''],
    queryFn: () => projectsService.getProjects({ limit: 50, offset: 0, search: search || undefined }),
    refetchInterval: 15_000
  })
}

export function useProject(projectId: string) {
  return useQuery({
    queryKey: ['project', projectId],
    queryFn: () => projectsService.getProjectById(projectId),
    enabled: Boolean(projectId),
    refetchInterval: 15_000
  })
}

export function useHostsForProjects() {
  return useQuery({
    queryKey: ['hosts', 'for-projects'],
    queryFn: () => hostsService.getHosts({ limit: 100, offset: 0 })
  })
}

export function useProjectDeployments(projectId: string) {
  return useQuery({
    queryKey: ['project-deployments', projectId],
    queryFn: () => projectsService.getProjectDeployments(projectId, { limit: 30, offset: 0 }),
    enabled: Boolean(projectId),
    refetchInterval: 10_000
  })
}

export function useDeploymentDetail(deploymentId: string | null) {
  return useQuery({
    queryKey: ['deployment', deploymentId],
    queryFn: () => projectsService.getDeploymentById(deploymentId!),
    enabled: Boolean(deploymentId),
    refetchInterval: (query) => (query.state.data?.status === 'running' ? 3_000 : false)
  })
}

export function useCreateProject() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateProjectRequest) => projectsService.createProject(body),
    onSuccess: () => {
      toast.success('Đã tạo project thành công')
      void qc.invalidateQueries({ queryKey: ['projects'] })
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Không thể tạo project')
  })
}

export function useUpdateProject() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateProjectRequest }) => projectsService.updateProject(id, body),
    onSuccess: (_data, vars) => {
      toast.success('Đã cập nhật project')
      void qc.invalidateQueries({ queryKey: ['projects'] })
      void qc.invalidateQueries({ queryKey: ['project', vars.id] })
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Không thể cập nhật project')
  })
}

export function useDeleteProject() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => projectsService.deleteProject(id),
    onSuccess: () => {
      toast.success('Đã xoá project')
      void qc.invalidateQueries({ queryKey: ['projects'] })
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Không thể xoá project')
  })
}

export function useTriggerDeploy() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (projectId: string) => projectsService.triggerDeploy(projectId),
    onSuccess: (_dep, projectId) => {
      toast.success('Đã bắt đầu tiến trình deploy')
      void qc.invalidateQueries({ queryKey: ['projects'] })
      void qc.invalidateQueries({ queryKey: ['project', projectId] })
      void qc.invalidateQueries({ queryKey: ['project-deployments', projectId] })
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Không thể bắt đầu deploy')
  })
}

export function useTriggerRollback() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ projectId, targetRelease }: { projectId: string; targetRelease?: string }) =>
      projectsService.triggerRollback(projectId, targetRelease),
    onSuccess: (_dep, vars) => {
      toast.success('Đã bắt đầu rollback về bản trước')
      void qc.invalidateQueries({ queryKey: ['projects'] })
      void qc.invalidateQueries({ queryKey: ['project', vars.projectId] })
      void qc.invalidateQueries({ queryKey: ['project-deployments', vars.projectId] })
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Không thể rollback')
  })
}

export function useCancelDeployment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (deploymentId: string) => projectsService.cancelDeployment(deploymentId),
    onSuccess: (dep) => {
      toast.info('Đã huỷ phiên deploy')
      void qc.invalidateQueries({ queryKey: ['deployment', dep.id] })
      void qc.invalidateQueries({ queryKey: ['project-deployments', dep.projectId] })
      void qc.invalidateQueries({ queryKey: ['projects'] })
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Không thể huỷ deploy')
  })
}

export function useGenerateDeployKey() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (projectId: string) => projectsService.generateDeployKey(projectId),
    onSuccess: (_res, projectId) => {
      toast.success('Đã sinh Deploy Key trực tiếp trên máy chủ đích')
      void qc.invalidateQueries({ queryKey: ['project', projectId] })
      void qc.invalidateQueries({ queryKey: ['projects'] })
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Không thể sinh Deploy Key')
  })
}

export function useCheckRepoAccess() {
  return useMutation({
    mutationFn: (projectId: string) => projectsService.checkRepoAccess(projectId),
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Kiểm tra repository thất bại')
  })
}
