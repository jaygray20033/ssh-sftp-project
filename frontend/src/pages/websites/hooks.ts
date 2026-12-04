import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { httpMonitorsService } from '@lib/services/http-monitors.service'
import type { CreateHttpMonitorRequest, UpdateHttpMonitorRequest } from '@lib/types'

export function useHttpMonitors() {
  return useQuery({
    queryKey: ['http-monitors'],
    queryFn: () => httpMonitorsService.getHttpMonitors(),
    refetchInterval: 30_000
  })
}

export function useCreateHttpMonitor() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateHttpMonitorRequest) => httpMonitorsService.createHttpMonitor(body),
    onSuccess: () => {
      toast.success('Đã thêm website giám sát')
      void qc.invalidateQueries({ queryKey: ['http-monitors'] })
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Không thể thêm website')
  })
}

export function useUpdateHttpMonitor() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateHttpMonitorRequest }) =>
      httpMonitorsService.updateHttpMonitor(id, body),
    onSuccess: () => {
      toast.success('Đã cập nhật website')
      void qc.invalidateQueries({ queryKey: ['http-monitors'] })
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Không thể cập nhật website')
  })
}

export function useDeleteHttpMonitor() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => httpMonitorsService.deleteHttpMonitor(id),
    onSuccess: () => {
      toast.success('Đã xoá website')
      void qc.invalidateQueries({ queryKey: ['http-monitors'] })
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Không thể xoá website')
  })
}

export function useCheckHttpMonitor() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => httpMonitorsService.checkHttpMonitor(id),
    onSuccess: (m) => {
      if (m.lastStatus === 'up') {
        toast.success(`${m.name}: HTTP ${m.statusCode} (${m.responseMs}ms)`)
      } else {
        toast.error(`${m.name}: ${m.lastError ?? 'Không phản hồi'}`)
      }
      void qc.invalidateQueries({ queryKey: ['http-monitors'] })
      void qc.invalidateQueries({ queryKey: ['alert-events'] })
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Kiểm tra thất bại')
  })
}
