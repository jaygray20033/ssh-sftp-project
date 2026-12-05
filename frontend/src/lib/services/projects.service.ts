import { http } from '../axios'
import type {
  CheckRepoAccessResult,
  CreateProjectRequest,
  Deployment,
  PaginatedDeployments,
  PaginatedProjects,
  PresetDefinition,
  Project,
  UpdateProjectRequest
} from '../types'

export async function getProjectPresets(): Promise<PresetDefinition[]> {
  const { data } = await http.get<{ presets: PresetDefinition[] }>('/projects/presets')
  return data.presets
}

export async function getProjects(params?: {
  limit?: number
  offset?: number
  search?: string
  hostId?: string
}): Promise<PaginatedProjects> {
  const { data } = await http.get<{ projects: PaginatedProjects }>('/projects', { params })
  return data.projects
}

export async function getProjectById(id: string): Promise<Project> {
  const { data } = await http.get<{ project: Project }>(`/projects/${id}`)
  return data.project
}

export async function createProject(body: CreateProjectRequest): Promise<Project> {
  const { data } = await http.post<{ project: Project }>('/projects', body)
  return data.project
}

export async function updateProject(id: string, body: UpdateProjectRequest): Promise<Project> {
  const { data } = await http.patch<{ project: Project }>(`/projects/${id}`, body)
  return data.project
}

export async function deleteProject(id: string): Promise<void> {
  await http.delete(`/projects/${id}`)
}

export async function triggerDeploy(projectId: string): Promise<Deployment> {
  const { data } = await http.post<{ deployment: Deployment }>(`/projects/${projectId}/deploy`)
  return data.deployment
}

export async function triggerRollback(projectId: string, targetRelease?: string): Promise<Deployment> {
  const { data } = await http.post<{ deployment: Deployment }>(`/projects/${projectId}/rollback`, {
    ...(targetRelease ? { targetRelease } : {})
  })
  return data.deployment
}

export async function getProjectDeployments(
  projectId: string,
  params?: { limit?: number; offset?: number }
): Promise<PaginatedDeployments> {
  const { data } = await http.get<{ deployments: PaginatedDeployments }>(`/projects/${projectId}/deployments`, {
    params
  })
  return data.deployments
}

export async function generateDeployKey(projectId: string): Promise<{ publicKey: string }> {
  const { data } = await http.post<{ publicKey: string }>(`/projects/${projectId}/deploy-key`)
  return data
}

export async function checkRepoAccess(projectId: string): Promise<CheckRepoAccessResult> {
  const { data } = await http.post<CheckRepoAccessResult>(`/projects/${projectId}/check-repo`)
  return data
}

export async function getDeploymentById(deploymentId: string): Promise<Deployment> {
  const { data } = await http.get<{ deployment: Deployment }>(`/deployments/${deploymentId}`)
  return data.deployment
}

export async function cancelDeployment(deploymentId: string): Promise<Deployment> {
  const { data } = await http.post<{ deployment: Deployment }>(`/deployments/${deploymentId}/cancel`)
  return data.deployment
}

export async function createDeployLogTicket(deploymentId: string): Promise<{ ticket: string }> {
  const { data } = await http.post<{ ticket: string }>(`/deployments/${deploymentId}/tickets`)
  return data
}

export const projectsService = {
  getProjectPresets,
  getProjects,
  getProjectById,
  createProject,
  updateProject,
  deleteProject,
  triggerDeploy,
  triggerRollback,
  getProjectDeployments,
  generateDeployKey,
  checkRepoAccess,
  getDeploymentById,
  cancelDeployment,
  createDeployLogTicket
}
