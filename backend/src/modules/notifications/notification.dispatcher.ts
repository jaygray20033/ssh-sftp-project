import crypto from 'node:crypto'

import logger from '@common/config/logger'
import {
  NOTIFICATION_MAX_RETRIES,
  NOTIFICATION_SIGNATURE_HEADER,
  NOTIFICATION_WEBHOOK_TIMEOUT_MS,
  NotificationChannelType
} from '@common/constants/notification.constant'
import { BadRequestError } from '@common/errors'
import EmailService from '@common/services/email.service'
import { maskSecrets } from '@common/utils/mask-secrets'
import { safeHttpRequest, SafeHttpRequestOptions, SafeHttpResponse } from '@common/utils/safe-http'

import type { NotificationChannel } from '@entities/notification-channel.entity'

import { decryptChannelConfig } from './notification.mapper'

export interface NotificationPayload {
  event: 'alert.firing' | 'alert.resolved' | 'channel.test' | 'workflow.completed' | 'workflow.failed'
  timestamp: string
  title: string
  summary: string
  alert?: {
    eventId: string
    ruleId: string | null
    hostId: string | null
    hostLabel: string
    metric: string
    state: 'firing' | 'resolved'
    value: number
    threshold: number
    startedAt: string
    resolvedAt: string | null
  }
}

export interface DispatcherDependencies {
  httpRequest?: (options: SafeHttpRequestOptions) => Promise<SafeHttpResponse>
  telegramFetch?: typeof fetch
  sendEmail?: (to: string, subject: string, html: string) => Promise<void>
  sleep?: (ms: number) => Promise<void>
}

const BACKOFF_MS = [250, 750, 1500] as const

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms)
    t.unref()
  })

const escapeHtml = (input: string): string =>
  input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

export const computeWebhookSignature = (secret: string, rawBody: string): string =>
  `sha256=${crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex')}`

class NonRetryableDeliveryError extends Error {
  constructor(message: string) {
    super(message)
  }
}

// Intentionally omits `cause` so raw secret values (e.g. Telegram bot URL tokens) cannot leak through nested errors.
const toMaskedDeliveryError = (err: unknown, secretsToMask: string[]): Error => {
  const rawMessage = err instanceof Error ? err.message : String(err)
  const safeMessage = maskSecrets(rawMessage, secretsToMask)
  return err instanceof BadRequestError ? new BadRequestError(safeMessage) : new Error(safeMessage)
}

const runWithRetry = async (
  task: () => Promise<void>,
  sleep: (ms: number) => Promise<void>,
  maxRetries = NOTIFICATION_MAX_RETRIES
): Promise<void> => {
  let lastError: unknown
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      await task()
      return
    } catch (err) {
      lastError = err
      if (err instanceof BadRequestError || err instanceof NonRetryableDeliveryError) {
        throw err
      }
      if (attempt < maxRetries) {
        const delayMs = BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)]
        await sleep(delayMs)
      }
    }
  }
  throw lastError
}

class NotificationDispatcher {
  private static emailServiceInstance: EmailService | null = null

  private static getEmailService(): EmailService {
    if (!this.emailServiceInstance) {
      this.emailServiceInstance = new EmailService()
    }
    return this.emailServiceInstance
  }

  /** Sends one notification payload to a single channel. Throws a secret-masked error on failure. */
  static async sendToChannel(
    channel: NotificationChannel,
    payload: NotificationPayload,
    deps: DispatcherDependencies = {}
  ): Promise<void> {
    const httpRequest = deps.httpRequest ?? safeHttpRequest
    const telegramFetch = deps.telegramFetch ?? fetch
    const sendEmail =
      deps.sendEmail ?? ((to, subject, html) => this.getEmailService().sendAlertEmail(to, subject, html))
    const sleep = deps.sleep ?? defaultSleep

    const config = decryptChannelConfig(channel)
    const secretsToMask: string[] = []

    try {
      if (channel.type === NotificationChannelType.WEBHOOK) {
        const wh = config as { url: string; secret?: string }
        if (wh.secret) secretsToMask.push(wh.secret)

        const rawBody = JSON.stringify(payload)
        const headers: Record<string, string> = {
          'content-type': 'application/json'
        }
        if (wh.secret) {
          headers[NOTIFICATION_SIGNATURE_HEADER] = computeWebhookSignature(wh.secret, rawBody)
        }

        await runWithRetry(async () => {
          const response = await httpRequest({
            url: wh.url,
            method: 'POST',
            headers,
            body: rawBody,
            timeoutMs: NOTIFICATION_WEBHOOK_TIMEOUT_MS
          })

          if (response.statusCode >= 200 && response.statusCode < 300) return
          if (response.statusCode >= 400 && response.statusCode < 500 && response.statusCode !== 429) {
            throw new NonRetryableDeliveryError(`Webhook responded with HTTP ${response.statusCode}`)
          }
          throw new Error(`Webhook responded with HTTP ${response.statusCode}`)
        }, sleep)
        return
      }

      if (channel.type === NotificationChannelType.TELEGRAM) {
        const tg = config as { botToken: string; chatId: string }
        const encodedToken = encodeURIComponent(tg.botToken)
        secretsToMask.push(tg.botToken, encodedToken)
        const endpoint = `https://api.telegram.org/bot${encodedToken}/sendMessage`
        const text = `${payload.title}\n${payload.summary}`

        await runWithRetry(async () => {
          const res = await telegramFetch(endpoint, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ chat_id: tg.chatId, text }),
            signal: AbortSignal.timeout(NOTIFICATION_WEBHOOK_TIMEOUT_MS)
          })
          if (res.ok) return
          if (res.status >= 400 && res.status < 500 && res.status !== 429) {
            throw new NonRetryableDeliveryError(`Telegram API responded with HTTP ${res.status}`)
          }
          throw new Error(`Telegram API responded with HTTP ${res.status}`)
        }, sleep)
        return
      }

      const em = config as { to: string }
      const html = `<div style="font-family:sans-serif;line-height:1.5"><h3>${escapeHtml(payload.title)}</h3><p>${escapeHtml(payload.summary)}</p><p style="color:#64748b;font-size:12px">${escapeHtml(payload.timestamp)}</p></div>`
      await sendEmail(em.to, `[ShellDeck] ${payload.title}`, html)
    } catch (err) {
      throw toMaskedDeliveryError(err, secretsToMask)
    }
  }

  /** Fan-out to multiple channels: one failing channel never prevents the others from succeeding. */
  static async sendToChannels(
    channels: NotificationChannel[],
    payload: NotificationPayload,
    deps: DispatcherDependencies = {}
  ): Promise<{ succeeded: number; failed: number }> {
    const results = await Promise.allSettled(
      channels.map(async (channel) => {
        try {
          await this.sendToChannel(channel, payload, deps)
        } catch (err) {
          logger.warn(
            {
              channelId: channel.id,
              channelType: channel.type,
              err: err instanceof Error ? err.message : String(err)
            },
            'Notification delivery failed'
          )
          throw err
        }
      })
    )

    const succeeded = results.filter((r) => r.status === 'fulfilled').length
    return { succeeded, failed: results.length - succeeded }
  }
}

export default NotificationDispatcher
