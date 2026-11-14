import { http } from '../axios'
import type { SftpListResponse } from '../types'

export async function listFiles(hostId: string, path: string = ''): Promise<SftpListResponse> {
  const { data } = await http.get<SftpListResponse>(`/hosts/${hostId}/sftp/list`, {
    params: { path }
  })
  return data
}

export async function downloadFileBlob(hostId: string, filePath: string): Promise<Blob> {
  const { data } = await http.get<Blob>(`/hosts/${hostId}/sftp/download`, {
    params: { path: filePath },
    responseType: 'blob'
  })
  return data
}

export async function downloadFile(hostId: string, filePath: string, fileName?: string): Promise<void> {
  const blob = await downloadFileBlob(hostId, filePath)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName || filePath.split('/').pop() || 'download'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export async function uploadFiles(
  hostId: string,
  dirPath: string,
  files: File[],
  onProgress?: (percent: number) => void
): Promise<{ targetDir: string; uploaded: string[] }> {
  const formData = new FormData()
  for (const file of files) {
    formData.append('files', file)
  }

  const { data } = await http.post<{ targetDir: string; uploaded: string[] }>(
    `/hosts/${hostId}/sftp/upload`,
    formData,
    {
      params: { path: dirPath },
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (event) => {
        if (onProgress && event.total && event.total > 0) {
          onProgress(Math.round((event.loaded * 100) / event.total))
        }
      }
    }
  )
  return data
}

export async function mkdir(hostId: string, dirPath: string): Promise<{ path: string }> {
  const { data } = await http.post<{ path: string }>(`/hosts/${hostId}/sftp/mkdir`, { path: dirPath })
  return data
}

export async function renameEntry(hostId: string, from: string, to: string): Promise<{ from: string; to: string }> {
  const { data } = await http.patch<{ from: string; to: string }>(`/hosts/${hostId}/sftp/rename`, { from, to })
  return data
}

export async function deleteEntry(
  hostId: string,
  targetPath: string,
  recursive: boolean = false
): Promise<{ path: string }> {
  const { data } = await http.delete<{ path: string }>(`/hosts/${hostId}/sftp`, {
    params: { path: targetPath, recursive }
  })
  return data
}

export const sftpService = {
  listFiles,
  downloadFileBlob,
  downloadFile,
  uploadFiles,
  mkdir,
  renameEntry,
  deleteEntry
}
