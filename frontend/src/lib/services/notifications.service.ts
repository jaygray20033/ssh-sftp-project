import { http } from '../axios'
import type { CreateNotificationChannelRequest, NotificationChannel, UpdateNotificationChannelRequest } from '../types'

export async function getNotificationChannels(): Promise<NotificationChannel[]> {
  const { data } = await http.get<{ channels: NotificationChannel[] }>('/notification-channels')
  return data.channels
}

export async function createNotificationChannel(body: CreateNotificationChannelRequest): Promise<NotificationChannel> {
  const { data } = await http.post<{ channel: NotificationChannel }>('/notification-channels', body)
  return data.channel
}

export async function updateNotificationChannel(
  id: string,
  body: UpdateNotificationChannelRequest
): Promise<NotificationChannel> {
  const { data } = await http.patch<{ channel: NotificationChannel }>(`/notification-channels/${id}`, body)
  return data.channel
}

export async function deleteNotificationChannel(id: string): Promise<void> {
  await http.delete(`/notification-channels/${id}`)
}

export async function testNotificationChannel(id: string): Promise<{ ok: true }> {
  const { data } = await http.post<{ ok: true }>(`/notification-channels/${id}/test`)
  return data
}

export const notificationsService = {
  getNotificationChannels,
  createNotificationChannel,
  updateNotificationChannel,
  deleteNotificationChannel,
  testNotificationChannel
}
