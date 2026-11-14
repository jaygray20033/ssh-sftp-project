import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { hostsService } from '@lib/services/hosts.service'
import type { CreateHostRequest, Host, UpdateHostRequest } from '@lib/types'
import { useHostsStore } from './store'

export function useHosts() {
  const qc = useQueryClient()
  const ui = useHostsStore()
  const search = ui.search.trim()
  const tag = ui.selectedTag.trim()

  const query = useQuery({
    queryKey: ['hosts', search, tag],
    queryFn: () => hostsService.getHosts({ search: search || undefined, tag: tag || undefined })
  })

  const saveMutation = useMutation({
    mutationFn: ({ id, data }: { id?: string; data: CreateHostRequest | UpdateHostRequest }) =>
      id ? hostsService.updateHost(id, data as UpdateHostRequest) : hostsService.createHost(data as CreateHostRequest),
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: ['hosts'] })
      toast.success(id ? 'Đã cập nhật host' : 'Đã thêm host mới')
      ui.closeModal()
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : 'Đã xảy ra lỗi')
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => hostsService.deleteHost(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['hosts'] })
      toast.success('Đã xoá host')
      ui.closeDeleteDialog()
    },
    onError: () => toast.error('Không thể xoá host')
  })

  const testMutation = useMutation({
    mutationFn: async (host: Host) => {
      ui.setTestingHostId(host.id)
      const result = await hostsService.testHost(host.id)
      return { host, result }
    },
    onSuccess: ({ host, result }) => {
      ui.setTestingHostId(null)
      if (result.ok) {
        qc.invalidateQueries({ queryKey: ['hosts'] })
        toast.success(`Kết nối SSH tới "${host.name}" thành công (${result.latencyMs}ms)`)
        return
      }

      if ((result.code === 'HOST_KEY_UNVERIFIED' || result.code === 'HOST_KEY_CHANGED') && result.fingerprint) {
        ui.openTrustDialog({
          host,
          fingerprint: result.fingerprint,
          isChanged: result.code === 'HOST_KEY_CHANGED'
        })
        return
      }

      const errorMessages: Record<string, string> = {
        AUTH_FAILED: 'Xác thực SSH thất bại (sai mật khẩu, private key hoặc passphrase)',
        TIMEOUT: 'Quá thời gian chờ kết nối SSH (timeout)',
        REFUSED: 'Máy chủ từ chối kết nối hoặc không thể truy cập'
      }
      toast.error(errorMessages[result.code] || result.message || 'Kiểm tra kết nối thất bại')
    },
    onError: (e: unknown) => {
      ui.setTestingHostId(null)
      toast.error(e instanceof Error ? e.message : 'Không thể kiểm tra kết nối host')
    }
  })

  const trustMutation = useMutation({
    mutationFn: ({ hostId, fingerprint }: { hostId: string; fingerprint: string }) =>
      hostsService.trustHostKey(hostId, fingerprint),
    onSuccess: (updatedHost) => {
      qc.invalidateQueries({ queryKey: ['hosts'] })
      qc.invalidateQueries({ queryKey: ['sftp'] })
      toast.success(`Đã tin tưởng host key cho "${updatedHost.name}"`)
      ui.closeTrustDialog()
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : 'Không thể lưu host key fingerprint')
  })

  return {
    hosts: query.data?.entries ?? [],
    total: query.data?.total_count ?? 0,
    isLoading: query.isLoading,
    isError: query.isError,
    isSaving: saveMutation.isPending,
    isDeleting: deleteMutation.isPending,
    isTrusting: trustMutation.isPending,
    ...ui,
    submitHost: (data: CreateHostRequest | UpdateHostRequest) => saveMutation.mutate({ id: ui.editingHost?.id, data }),
    confirmDelete: () => {
      if (ui.deletingHostId) deleteMutation.mutate(ui.deletingHostId)
    },
    testHostConnection: (host: Host) => testMutation.mutate(host),
    confirmTrustHostKey: () => {
      if (ui.trustDialog) {
        trustMutation.mutate({
          hostId: ui.trustDialog.host.id,
          fingerprint: ui.trustDialog.fingerprint
        })
      }
    }
  }
}
