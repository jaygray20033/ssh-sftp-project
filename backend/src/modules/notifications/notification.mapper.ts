import { NotificationChannelType } from '@common/constants/notification.constant'
import { CryptoService } from '@common/services'

import type { NotificationChannel } from '@entities/notification-channel.entity'

import { StoredChannelConfig } from './dto'

export interface NotificationChannelResponse {
  id: string
  name: string
  type: NotificationChannelType
  enabled: boolean
  // Secrets (botToken, secret) are NEVER returned — only boolean presence flags + non-secret destination hints.
  hasBotToken: boolean
  hasSecret: boolean
  chatId: string | null
  webhookUrl: string | null
  emailTo: string | null
  createdAt: Date
  updatedAt: Date
}

export const decryptChannelConfig = (channel: NotificationChannel): StoredChannelConfig =>
  JSON.parse(CryptoService.decrypt(channel.encryptedConfig)) as StoredChannelConfig

/**
 * Strips query parameters / hashes from webhook URLs in list/detail responses just in case
 * a user pasted a query token, and NEVER exposes `botToken` or `secret`.
 */
const safeUrlHint = (rawUrl: string): string => {
  try {
    const parsed = new URL(rawUrl)
    return `${parsed.origin}${parsed.pathname}`
  } catch {
    return ''
  }
}

export const toNotificationChannelResponse = (channel: NotificationChannel): NotificationChannelResponse => {
  const config = decryptChannelConfig(channel)

  if (channel.type === NotificationChannelType.TELEGRAM) {
    const tg = config as { botToken: string; chatId: string }
    return {
      id: channel.id,
      name: channel.name,
      type: channel.type,
      enabled: channel.enabled,
      hasBotToken: Boolean(tg.botToken),
      hasSecret: false,
      chatId: tg.chatId,
      webhookUrl: null,
      emailTo: null,
      createdAt: channel.createdAt,
      updatedAt: channel.updatedAt
    }
  }

  if (channel.type === NotificationChannelType.WEBHOOK) {
    const wh = config as { url: string; secret?: string }
    return {
      id: channel.id,
      name: channel.name,
      type: channel.type,
      enabled: channel.enabled,
      hasBotToken: false,
      hasSecret: Boolean(wh.secret),
      chatId: null,
      webhookUrl: safeUrlHint(wh.url),
      emailTo: null,
      createdAt: channel.createdAt,
      updatedAt: channel.updatedAt
    }
  }

  const em = config as { to: string }
  return {
    id: channel.id,
    name: channel.name,
    type: channel.type,
    enabled: channel.enabled,
    hasBotToken: false,
    hasSecret: false,
    chatId: null,
    webhookUrl: null,
    emailTo: em.to,
    createdAt: channel.createdAt,
    updatedAt: channel.updatedAt
  }
}
