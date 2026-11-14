import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '@lib/axios'
import { hostsService } from '@lib/services/hosts.service'
import { sftpService } from '@lib/services/sftp.service'
import type { SftpEntry } from '@lib/types'
import { useFilesStore } from './store'

export function isHostKeyUnverifiedError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false
  if (error.status === 409 && /HOST_KEY_UNVERIFIED|HOST_KEY_CHANGED/i.test(error.message)) return true
  const body = error.data as { errors?: Array<{ code?: string }> } | undefined
  return Boolean(body?.errors?.some((e) => e.code === 'HOST_KEY_UNVERIFIED' || e.code === 'HOST_KEY_CHANGED'))
}

export function useSftp(hostId: string | undefined) {
  const qc = useQueryClient()
  const ui = useFilesStore()

  const hostsQuery = useQuery({
    queryKey: ['hosts', '', ''],
    queryFn: () => hostsService.getHosts({ limit: 100 })
  })

  const hostQuery = useQuery({
    queryKey: ['host', hostId],
    queryFn: () => hostsService.getHost(hostId!),
    enabled: Boolean(hostId)
  })

  const listQuery = useQuery({
    queryKey: ['sftp', hostId, ui.currentPath],
    queryFn: () => sftpService.listFiles(hostId!, ui.currentPath),
    enabled: Boolean(hostId),
    retry: (failureCount, error) => {
      if (isHostKeyUnverifiedError(error)) return false
      return failureCount < 1
    }
  })

  const cwd = listQuery.data?.cwd || ui.currentPath || '/'
  const homeDir = listQuery.data?.homeDir || '/'

  const uploadMutation = useMutation({
    mutationFn: async (files: File[]) => {
      ui.setUploadProgress(0)
      return sftpService.uploadFiles(hostId!, cwd, files, (percent) => {
        ui.setUploadProgress(percent)
      })
    },
    onSuccess: (res) => {
      ui.setUploadProgress(null)
      qc.invalidateQueries({ queryKey: ['sftp', hostId] })
      toast.success(`Đã tải lên ${res.uploaded.length} tệp thành công`)
    },
    onError: (e: unknown) => {
      ui.setUploadProgress(null)
      toast.error(e instanceof Error ? e.message : 'Tải tệp lên thất bại')
    }
  })

  const mkdirMutation = useMutation({
    mutationFn: (folderName: string) => {
      const cleanName = folderName.trim().replace(/^\/+|\/+$/g, '')
      const targetPath = cwd === '/' ? `/${cleanName}` : `${cwd}/${cleanName}`
      return sftpService.mkdir(hostId!, targetPath)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['sftp', hostId] })
      toast.success('Đã tạo thư mục mới')
      ui.closeMkdirModal()
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : 'Không thể tạo thư mục')
  })

  const renameMutation = useMutation({
    mutationFn: ({ from, newName }: { from: string; newName: string }) => {
      const cleanNew = newName.trim()
      const parentDir = from.substring(0, from.lastIndexOf('/')) || '/'
      const to = cleanNew.startsWith('/') ? cleanNew : parentDir === '/' ? `/${cleanNew}` : `${parentDir}/${cleanNew}`
      return sftpService.renameEntry(hostId!, from, to)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['sftp', hostId] })
      toast.success('Đã đổi tên thành công')
      ui.closeRenameModal()
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : 'Không thể đổi tên')
  })

  const deleteMutation = useMutation({
    mutationFn: ({ path, recursive }: { path: string; recursive: boolean }) =>
      sftpService.deleteEntry(hostId!, path, recursive),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['sftp', hostId] })
      toast.success('Đã xoá thành công')
      ui.closeDeleteModal()
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : 'Không thể xoá mục này')
  })

  const downloadEntry = async (entry: SftpEntry) => {
    if (!hostId) return
    try {
      ui.setDownloadingPath(entry.path)
      await sftpService.downloadFile(hostId, entry.path, entry.name)
      toast.success(`Đã tải xuống "${entry.name}"`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Không thể tải xuống tệp')
    } finally {
      ui.setDownloadingPath(null)
    }
  }

  const allEntries = listQuery.data?.entries ?? []
  const filteredEntries = ui.searchQuery.trim()
    ? allEntries.filter((e) => e.name.toLowerCase().includes(ui.searchQuery.trim().toLowerCase()))
    : allEntries

  return {
    hosts: hostsQuery.data?.entries ?? [],
    isLoadingHosts: hostsQuery.isLoading,
    host: hostQuery.data ?? null,
    cwd,
    homeDir,
    entries: filteredEntries,
    totalEntries: allEntries.length,
    isLoading: listQuery.isLoading,
    isFetching: listQuery.isFetching,
    error: listQuery.error,
    isUnverifiedHostKey: isHostKeyUnverifiedError(listQuery.error),
    refetch: listQuery.refetch,
    isUploading: uploadMutation.isPending,
    isCreatingDir: mkdirMutation.isPending,
    isRenaming: renameMutation.isPending,
    isDeleting: deleteMutation.isPending,
    ...ui,
    uploadFiles: (files: File[]) => uploadMutation.mutate(files),
    createFolder: (name: string) => mkdirMutation.mutate(name),
    renameEntry: (from: string, newName: string) => renameMutation.mutate({ from, newName }),
    confirmDeleteEntry: (recursive: boolean) => {
      if (ui.deletingEntry) {
        deleteMutation.mutate({ path: ui.deletingEntry.path, recursive })
      }
    },
    downloadEntry
  }
}
