import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { alertsService } from '@lib/services/alerts.service'
import { notificationsService } from '@lib/services/notifications.service'
import { hostsService } from '@lib/services/hosts.service'
import type {
  AlertState,
  CreateAlertRuleRequest,
  CreateNotificationChannelRequest,
  UpdateAlertRuleRequest,
  UpdateNotificationChannelRequest
} from '@lib/types'

export function useAlertEvents(params: { limit: number; offset: number; state?: AlertState }) {
  return useQuery({
    queryKey: ['alert-events', params],
    queryFn: () => alertsService.getAlertEvents(params),
    refetchInterval: 30_000
  })
}

export function useAlertRules() {
  return useQuery({
    queryKey: ['alert-rules'],
    queryFn: () => alertsService.getAlertRules({ limit: 100, offset: 0 })
  })
}

export function useHostsOptions() {
  return useQuery({
    queryKey: ['hosts', 'options'],
    queryFn: () => hostsService.getHosts({ limit: 100, offset: 0 })
  })
}

export function useCreateAlertRule() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateAlertRuleRequest) => alertsService.createAlertRule(body),
    onSuccess: () => {
      toast.success('Đã tạo luật cảnh báo')
      void qc.invalidateQueries({ queryKey: ['alert-rules'] })
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Không thể tạo luật cảnh báo')
  })
}

export function useUpdateAlertRule() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateAlertRuleRequest }) => alertsService.updateAlertRule(id, body),
    onSuccess: () => {
      toast.success('Đã cập nhật luật cảnh báo')
      void qc.invalidateQueries({ queryKey: ['alert-rules'] })
      void qc.invalidateQueries({ queryKey: ['alert-events'] })
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Không thể cập nhật luật cảnh báo')
  })
}

export function useDeleteAlertRule() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => alertsService.deleteAlertRule(id),
    onSuccess: () => {
      toast.success('Đã xoá luật cảnh báo')
      void qc.invalidateQueries({ queryKey: ['alert-rules'] })
      void qc.invalidateQueries({ queryKey: ['alert-events'] })
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Không thể xoá luật cảnh báo')
  })
}

export function useNotificationChannels() {
  return useQuery({
    queryKey: ['notification-channels'],
    queryFn: () => notificationsService.getNotificationChannels()
  })
}

export function useCreateNotificationChannel() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateNotificationChannelRequest) => notificationsService.createNotificationChannel(body),
    onSuccess: () => {
      toast.success('Đã thêm kênh thông báo')
      void qc.invalidateQueries({ queryKey: ['notification-channels'] })
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Không thể thêm kênh thông báo')
  })
}

export function useUpdateNotificationChannel() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateNotificationChannelRequest }) =>
      notificationsService.updateNotificationChannel(id, body),
    onSuccess: () => {
      toast.success('Đã cập nhật kênh thông báo')
      void qc.invalidateQueries({ queryKey: ['notification-channels'] })
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Không thể cập nhật kênh thông báo')
  })
}

export function useDeleteNotificationChannel() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => notificationsService.deleteNotificationChannel(id),
    onSuccess: () => {
      toast.success('Đã xoá kênh thông báo')
      void qc.invalidateQueries({ queryKey: ['notification-channels'] })
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Không thể xoá kênh thông báo')
  })
}

export function useTestNotificationChannel() {
  return useMutation({
    mutationFn: (id: string) => notificationsService.testNotificationChannel(id),
    onSuccess: () => toast.success('Đã gửi tin nhắn thử thành công!'),
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Gửi thử thất bại')
  })
}
