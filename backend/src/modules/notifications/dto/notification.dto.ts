import { z } from 'zod/v4'

import { NOTIFICATION_CHANNEL_NAME_MAX_LENGTH, NotificationChannelType } from '@common/constants/notification.constant'

const TelegramConfigSchema = z.object({
  botToken: z.string().trim().min(1).max(256),
  chatId: z.string().trim().min(1).max(128)
})

const WebhookConfigSchema = z.object({
  url: z.url().max(2048),
  secret: z.string().min(1).max(256).optional()
})

const EmailConfigSchema = z.object({
  to: z.email().max(255)
})

const CreateTelegramChannelSchema = z.object({
  name: z.string().trim().min(1).max(NOTIFICATION_CHANNEL_NAME_MAX_LENGTH).optional(),
  type: z.literal(NotificationChannelType.TELEGRAM),
  config: TelegramConfigSchema,
  enabled: z.boolean().default(true)
})

const CreateWebhookChannelSchema = z.object({
  name: z.string().trim().min(1).max(NOTIFICATION_CHANNEL_NAME_MAX_LENGTH).optional(),
  type: z.literal(NotificationChannelType.WEBHOOK),
  config: WebhookConfigSchema,
  enabled: z.boolean().default(true)
})

const CreateEmailChannelSchema = z.object({
  name: z.string().trim().min(1).max(NOTIFICATION_CHANNEL_NAME_MAX_LENGTH).optional(),
  type: z.literal(NotificationChannelType.EMAIL),
  config: EmailConfigSchema,
  enabled: z.boolean().default(true)
})

const CreateNotificationChannelBodyBaseSchema = z.discriminatedUnion('type', [
  CreateTelegramChannelSchema,
  CreateWebhookChannelSchema,
  CreateEmailChannelSchema
])

export const CreateNotificationChannelBodySchema = CreateNotificationChannelBodyBaseSchema.meta({
  example: {
    name: 'Ops Webhook',
    type: NotificationChannelType.WEBHOOK,
    config: { url: 'https://hooks.example.com/shelldeck', secret: 'my-hmac-secret' },
    enabled: true
  }
})

// Partial config on PATCH: omitting botToken/secret preserves the stored encrypted secret.
const UpdateNotificationChannelBodyBaseSchema = z.object({
  name: z.string().trim().min(1).max(NOTIFICATION_CHANNEL_NAME_MAX_LENGTH).optional(),
  enabled: z.boolean().optional(),
  config: z
    .object({
      botToken: z.string().trim().max(256).optional(),
      chatId: z.string().trim().min(1).max(128).optional(),
      url: z.url().max(2048).optional(),
      secret: z.string().max(256).nullable().optional(),
      to: z.email().max(255).optional()
    })
    .optional()
})

export const UpdateNotificationChannelBodySchema = UpdateNotificationChannelBodyBaseSchema.meta({
  example: { enabled: false }
})

export type CreateNotificationChannelBody = z.infer<typeof CreateNotificationChannelBodySchema>
export type UpdateNotificationChannelBody = z.infer<typeof UpdateNotificationChannelBodySchema>

export type StoredChannelConfig =
  { botToken: string; chatId: string } | { url: string; secret?: string } | { to: string }
