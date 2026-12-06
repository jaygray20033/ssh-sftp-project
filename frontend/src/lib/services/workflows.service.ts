import { http } from '../axios'
import type { CreateWorkflowRequest, HostLayoutInspection, WorkflowRunView, WorkflowView } from '../types'

export const workflowsService = {
  inspectHostLayout: async (hostId: string): Promise<HostLayoutInspection> => {
    const { data } = await http.get<{ layout: HostLayoutInspection }>(`/workflows/host-layout/${hostId}`)
    return data.layout
  },

  listWorkflows: async (): Promise<WorkflowView[]> => {
    const { data } = await http.get<{ workflows: WorkflowView[] }>('/workflows')
    return data.workflows
  },

  getWorkflowDetail: async (id: string): Promise<{ workflow: WorkflowView; runs: WorkflowRunView[] }> => {
    const { data } = await http.get<{ workflow: WorkflowView; runs: WorkflowRunView[] }>(`/workflows/${id}`)
    return data
  },

  getWorkflowRun: async (workflowId: string, runId: string): Promise<WorkflowRunView> => {
    const { data } = await http.get<{ run: WorkflowRunView }>(`/workflows/${workflowId}/runs/${runId}`)
    return data.run
  },

  createWorkflow: async (
    body: CreateWorkflowRequest
  ): Promise<{ workflow: WorkflowView; initialRun: WorkflowRunView | null }> => {
    const { data } = await http.post<{ workflow: WorkflowView; initialRun: WorkflowRunView | null }>('/workflows', body)
    return data
  },

  deleteWorkflow: async (id: string): Promise<void> => {
    await http.delete(`/workflows/${id}`)
  },

  triggerRun: async (id: string): Promise<WorkflowRunView> => {
    const { data } = await http.post<{ run: WorkflowRunView }>(`/workflows/${id}/run`)
    return data.run
  },

  uploadArchiveAndRun: async (id: string, archiveFile: File): Promise<WorkflowRunView> => {
    const form = new FormData()
    form.append('archive', archiveFile, archiveFile.name || 'project.zip')
    const { data } = await http.post<{ run: WorkflowRunView }>(`/workflows/${id}/upload-run`, form, {
      headers: { 'Content-Type': 'multipart/form-data' }
    })
    return data.run
  }
}
