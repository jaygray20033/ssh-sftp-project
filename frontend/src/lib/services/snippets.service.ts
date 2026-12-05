import { http } from '../axios'
import type { MultiHostSnippetRunResponse, PaginatedSnippets, Snippet } from '../types'

export async function getSnippets(params: { limit?: number; offset?: number; search?: string } = {}) {
  const { data } = await http.get<{ snippets: PaginatedSnippets }>('/snippets', { params })
  return data.snippets
}

export async function createSnippet(body: { name: string; command: string; description?: string }) {
  const { data } = await http.post<{ snippet: Snippet }>('/snippets', body)
  return data.snippet
}

export async function deleteSnippet(id: string) {
  await http.delete(`/snippets/${id}`)
}

export async function runSnippetAcrossHosts(
  snippetId: string,
  body: { hostIds: string[]; timeoutSec: number; confirmed: true }
): Promise<MultiHostSnippetRunResponse> {
  const { data } = await http.post<MultiHostSnippetRunResponse>(`/snippets/${snippetId}/run`, body)
  return data
}

export const snippetsService = { getSnippets, createSnippet, deleteSnippet, runSnippetAcrossHosts }
