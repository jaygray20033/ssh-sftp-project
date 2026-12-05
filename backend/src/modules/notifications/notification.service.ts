import { StatusCodes } from 'http-status-codes'

import { AlertState } from '@common/constants/alert.constant'
import { NotificationChannelType } from '@common/constants/notification.constant'
import { AppError, BadRequestError, NotFoundError } from '@common/errors'
import { CryptoService } from '@common/services'
import { assertSafeHttpUrl } from '@common/utils/safe-http'

import { recordAudit } from '@modules/audit/audit.bus'

import type { AlertEvent } from '@entities/alert-event.entity'
import type { NotificationChannel } from '@entities/notification-channel.entity'

import { CreateNotificationChannelBody, StoredChannelConfig, UpdateNotificationChannelBody } from './dto'
import NotificationChannelRepository from './notification-channel.repository'
import NotificationDispatcher, { DispatcherDependencies, NotificationPayload } from './notification.dispatcher'
import { decryptChannelConfig, NotificationChannelResponse, toNotificationChannelResponse } from './notification.mapper'

const defaultChannelName = (type: NotificationChannelType): string => {
  switch (type) {
    case NotificationChannelType.TELEGRAM:
      return 'Telegram'
    case NotificationChannelType.WEBHOOK:
      return 'Webhook'
    case NotificationChannelType.EMAIL:
      return 'Email'
  }
}

export const buildAlertPayload = (event: AlertEvent): NotificationPayload => {
  const isFiring = event.state === AlertState.FIRING
  const title = isFiring
    ? `🚨 Cảnh báo: ${event.hostLabel} (${event.metric})`
    : `✅ Đã hồi phục: ${event.hostLabel} (${event.metric})`
  const summary = isFiring
    ? `Chỉ số ${event.metric} đạt ${event.value} (ngưỡng: ${event.threshold}) lúc ${event.startedAt.toISOString()}.`
    : `Chỉ số ${event.metric} trên ${event.hostLabel} đã trở lại bình thường lúc ${(event.resolvedAt ?? new Date()).toISOString()}.`

  return {
    event: isFiring ? 'alert.firing' : 'alert.resolved',
    timestamp: new Date().toISOString(),
    title,
    summary,
    alert: {
      eventId: event.id,
      ruleId: event.ruleId,
      hostId: event.hostId,
      hostLabel: event.hostLabel,
      metric: event.metric,
      state: event.state,
      value: Number(event.value),
      threshold: Number(event.threshold),
      startedAt: event.startedAt.toISOString(),
      resolvedAt: event.resolvedAt ? event.resolvedAt.toISOString() : null
    }
  }
}

class NotificationService {
  static async getChannels(userId: string): Promise<NotificationChannelResponse[]> {
    const channels = await NotificationChannelRepository.findAllByUserId(userId)
    return channels.map(toNotificationChannelResponse)
  }

  static async getChannelById(id: string, userId: string): Promise<NotificationChannelResponse> {
    return toNotificationChannelResponse(await this.getOwnedChannel(id, userId))
  }

  static async createChannel(dto: CreateNotificationChannelBody, userId: string): Promise<NotificationChannelResponse> {
    if (dto.type === NotificationChannelType.WEBHOOK) {
      await assertSafeHttpUrl(dto.config.url)
    }

    const encryptedConfig = CryptoService.encrypt(JSON.stringify(dto.config))
    const channel = await NotificationChannelRepository.create({
      name: dto.name?.trim() || defaultChannelName(dto.type),
      type: dto.type,
      encryptedConfig,
      enabled: dto.enabled,
      userId
    })

    await recordAudit({
      userId,
      action: 'notification_channel.create',
      targetType: 'notification_channel',
      targetId: channel.id,
      targetLabel: channel.name,
      metadata: { type: channel.type, enabled: channel.enabled }
    })

    return toNotificationChannelResponse(channel)
  }

  static async updateChannel(
    id: string,
    userId: string,
    dto: UpdateNotificationChannelBody
  ): Promise<NotificationChannelResponse> {
    const current = await this.getOwnedChannel(id, userId)
    const existingConfig = decryptChannelConfig(current)
    let nextConfig: StoredChannelConfig = existingConfig

    if (dto.config) {
      if (current.type === NotificationChannelType.TELEGRAM) {
        const prev = existingConfig as { botToken: string; chatId: string }
        nextConfig = {
          botToken: dto.config.botToken?.trim() ? dto.config.botToken.trim() : prev.botToken,
          chatId: dto.config.chatId?.trim() ? dto.config.chatId.trim() : prev.chatId
        }
      } else if (current.type === NotificationChannelType.WEBHOOK) {
        const prev = existingConfig as { url: string; secret?: string }
        const url = dto.config.url?.trim() ? dto.config.url.trim() : prev.url
        await assertSafeHttpUrl(url)
        const secret =
          dto.config.secret === null ? undefined : dto.config.secret?.trim() ? dto.config.secret.trim() : prev.secret
        nextConfig = secret ? { url, secret } : { url }
      } else {
        const prev = existingConfig as { to: string }
        const to = dto.config.to?.trim() ? dto.config.to.trim() : prev.to
        if (!to) throw new BadRequestError('Email address is required')
        nextConfig = { to }
      }
    }

    const updateData: Partial<NotificationChannel> = {}
    if (dto.name !== undefined) updateData.name = dto.name
    if (dto.enabled !== undefined) updateData.enabled = dto.enabled
    if (dto.config !== undefined) updateData.encryptedConfig = CryptoService.encrypt(JSON.stringify(nextConfig))

    if (Object.keys(updateData).length > 0) {
      await NotificationChannelRepository.update(id, userId, updateData)
      await recordAudit({
        userId,
        action: 'notification_channel.update',
        targetType: 'notification_channel',
        targetId: current.id,
        targetLabel: dto.name ?? current.name,
        metadata: { type: current.type, configUpdated: dto.config !== undefined }
      })
    }

    return this.getChannelById(id, userId)
  }

  static async deleteChannel(id: string, userId: string): Promise<void> {
    const channel = await this.getOwnedChannel(id, userId)
    await NotificationChannelRepository.delete(id, userId)
    await recordAudit({
      userId,
      action: 'notification_channel.delete',
      targetType: 'notification_channel',
      targetId: channel.id,
      targetLabel: channel.name,
      metadata: { type: channel.type }
    })
  }

  static async testChannel(id: string, userId: string, deps?: DispatcherDependencies): Promise<{ ok: true }> {
    const channel = await this.getOwnedChannel(id, userId)
    const payload: NotificationPayload = {
      event: 'channel.test',
      timestamp: new Date().toISOString(),
      title: '🔔 Tin nhắn thử từ ShellDeck',
      summary: `Kênh "${channel.name}" (${channel.type}) đã nhận được thông báo thử nghiệm thành công.`
    }

    try {
      await NotificationDispatcher.sendToChannel(channel, payload, deps)
      return { ok: true }
    } catch (err) {
      if (err instanceof BadRequestError) throw err
      throw new AppError(
        StatusCodes.BAD_GATEWAY,
        err instanceof Error ? err.message : 'Could not send test notification'
      )
    }
  }

  static async notifyAlertEvent(event: AlertEvent, deps?: DispatcherDependencies): Promise<void> {
    const channels = await NotificationChannelRepository.findEnabledByUserId(event.userId)
    if (channels.length === 0) return
    const payload = buildAlertPayload(event)
    await NotificationDispatcher.sendToChannels(channels, payload, deps)
  }

  static async getOwnedChannel(id: string, userId: string): Promise<NotificationChannel> {
    const channel = await NotificationChannelRepository.findByIdAndUserId(id, userId)
    if (!channel) throw new NotFoundError('Notification channel not found')
    return channel
  }
}

export default NotificationService
