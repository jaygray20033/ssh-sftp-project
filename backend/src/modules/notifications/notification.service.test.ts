import { beforeEach, describe, expect, it, vi } from 'vitest'

import env from '@common/config/env'
import { AlertState } from '@common/constants/alert.constant'
import { NOTIFICATION_SIGNATURE_HEADER, NotificationChannelType } from '@common/constants/notification.constant'
import { HostNotAllowedError } from '@common/utils/network-guard'
import { safeHttpRequest } from '@common/utils/safe-http'

import type { AlertEvent } from '@entities/alert-event.entity'
import type { NotificationChannel } from '@entities/notification-channel.entity'

import NotificationChannelRepository from './notification-channel.repository'
import NotificationDispatcher, { computeWebhookSignature } from './notification.dispatcher'
import NotificationService from './notification.service'

const store = new Map<string, NotificationChannel>()
let seq = 0

vi.mock('./notification-channel.repository', () => ({
  default: {
    findByIdAndUserId: vi.fn(async (id: string, userId: string) => {
      const ch = store.get(id)
      return ch && ch.userId === userId ? ch : null
    }),
    findAllByUserId: vi.fn(async (userId: string) => [...store.values()].filter((c) => c.userId === userId)),
    findEnabledByUserId: vi.fn(async (userId: string) =>
      [...store.values()].filter((c) => c.userId === userId && c.enabled)
    ),
    create: vi.fn(async (data: Partial<NotificationChannel>) => {
      const id = `ch-${++seq}`
      const now = new Date()
      const created = { id, createdAt: now, updatedAt: now, deletedAt: null, ...data } as NotificationChannel
      store.set(id, created)
      return created
    }),
    update: vi.fn(async (id: string, userId: string, data: Partial<NotificationChannel>) => {
      const cur = store.get(id)
      if (cur && cur.userId === userId) {
        store.set(id, { ...cur, ...data, updatedAt: new Date() } as NotificationChannel)
      }
    }),
    delete: vi.fn(async (id: string, userId: string) => {
      const cur = store.get(id)
      if (cur && cur.userId === userId) store.delete(id)
    })
  }
}))

const sampleEvent = (): AlertEvent =>
  ({
    id: 'evt-1',
    userId: 'user-1',
    ruleId: 'rule-1',
    hostId: 'host-1',
    hostLabel: 'prod-db',
    metric: 'disk',
    state: AlertState.FIRING,
    value: 92.5,
    threshold: 85,
    startedAt: new Date('2026-12-04T12:00:00.000Z'),
    resolvedAt: null,
    createdAt: new Date('2026-12-04T12:00:00.000Z')
  }) as AlertEvent

describe('NotificationService & NotificationDispatcher (M06)', () => {
  beforeEach(() => {
    store.clear()
    seq = 0
    env.ALLOW_PRIVATE_HOSTS = true
    vi.clearAllMocks()
  })

  it('encrypts config at rest and never exposes botToken or webhook secret in API responses', async () => {
    const tg = await NotificationService.createChannel(
      {
        name: 'TG Ops',
        type: NotificationChannelType.TELEGRAM,
        config: { botToken: '123456:SECRET_BOT_TOKEN', chatId: '-100999' },
        enabled: true
      },
      'user-1'
    )

    const wh = await NotificationService.createChannel(
      {
        name: 'WH Ops',
        type: NotificationChannelType.WEBHOOK,
        config: { url: 'https://hooks.example.com/alert?secretQuery=hide-me', secret: 'super-hmac-secret' },
        enabled: true
      },
      'user-1'
    )

    const rawTg = store.get(tg.id)!
    expect(rawTg.encryptedConfig.startsWith('v1:')).toBe(true)
    expect(rawTg.encryptedConfig).not.toContain('SECRET_BOT_TOKEN')

    const serialized = JSON.stringify([tg, wh])
    expect(serialized).not.toContain('SECRET_BOT_TOKEN')
    expect(serialized).not.toContain('super-hmac-secret')
    expect(serialized).not.toContain('hide-me')
    expect(tg.hasBotToken).toBe(true)
    expect(wh.hasSecret).toBe(true)
    expect(NotificationChannelRepository.create).toHaveBeenCalledTimes(2)
  })

  it('sends correct payload and X-ShellDeck-Signature HMAC header for webhook channels', async () => {
    await NotificationService.createChannel(
      {
        name: 'Signed Webhook',
        type: NotificationChannelType.WEBHOOK,
        config: { url: 'https://hooks.example.com/notify', secret: 'my-signing-key' },
        enabled: true
      },
      'user-1'
    )

    let capturedBody = ''
    let capturedHeaders: Record<string, string> = {}

    await NotificationService.notifyAlertEvent(sampleEvent(), {
      httpRequest: async (opts) => {
        capturedBody = opts.body ?? ''
        capturedHeaders = opts.headers ?? {}
        return { statusCode: 200, responseMs: 15, sslExpiresAt: null, body: 'ok' }
      },
      sleep: async () => {}
    })

    const parsed = JSON.parse(capturedBody) as { event: string; alert: { hostLabel: string; value: number } }
    expect(parsed.event).toBe('alert.firing')
    expect(parsed.alert).toMatchObject({
      hostLabel: 'prod-db',
      metric: 'disk',
      state: 'firing',
      value: 92.5,
      threshold: 85
    })
    expect(capturedHeaders[NOTIFICATION_SIGNATURE_HEADER]).toBe(computeWebhookSignature('my-signing-key', capturedBody))
  })

  it('blocks internal/loopback webhook URLs via SSRF guard when ALLOW_PRIVATE_HOSTS=false', async () => {
    env.ALLOW_PRIVATE_HOSTS = false

    await expect(
      NotificationService.createChannel(
        {
          name: 'Internal Metadata',
          type: NotificationChannelType.WEBHOOK,
          config: { url: 'http://169.254.169.254/latest/meta-data/' },
          enabled: true
        },
        'user-1'
      )
    ).rejects.toBeInstanceOf(HostNotAllowedError)

    await expect(safeHttpRequest({ url: 'http://127.0.0.1:8080/internal' })).rejects.toBeInstanceOf(HostNotAllowedError)
  })

  it('retries transient webhook failures up to 3 times with backoff and isolates failing channels', async () => {
    // Channel 1: fails all attempts (Telegram with leaked token in error -> must be masked and isolated)
    await NotificationService.createChannel(
      {
        name: 'Broken Telegram',
        type: NotificationChannelType.TELEGRAM,
        config: { botToken: '999:TOP_SECRET_TOKEN', chatId: '123' },
        enabled: true
      },
      'user-1'
    )

    // Channel 2: fails twice with 502 then succeeds on retry #2
    await NotificationService.createChannel(
      {
        name: 'Flaky Webhook',
        type: NotificationChannelType.WEBHOOK,
        config: { url: 'https://hooks.example.com/flaky' },
        enabled: true
      },
      'user-1'
    )

    // Channel 3: Email succeeds
    await NotificationService.createChannel(
      {
        name: 'Ops Email',
        type: NotificationChannelType.EMAIL,
        config: { to: 'ops@example.com' },
        enabled: true
      },
      'user-1'
    )

    let webhookAttempts = 0
    const emailsSent: string[] = []
    const sleeps: number[] = []

    const channels = [...store.values()]
    const summary = await NotificationDispatcher.sendToChannels(
      channels,
      {
        event: 'channel.test',
        timestamp: '2026-12-04T12:00:00.000Z',
        title: 'Test',
        summary: 'Hello'
      },
      {
        telegramFetch: (async (input: RequestInfo | URL) => {
          throw new Error(`connect ECONNREFUSED ${String(input)}`)
        }) as typeof fetch,
        httpRequest: async () => {
          webhookAttempts += 1
          if (webhookAttempts < 3) {
            return { statusCode: 502, responseMs: 10, sslExpiresAt: null, body: 'bad gateway' }
          }
          return { statusCode: 200, responseMs: 12, sslExpiresAt: null, body: 'ok' }
        },
        sendEmail: async (to) => {
          emailsSent.push(to)
        },
        sleep: async (ms) => {
          sleeps.push(ms)
        }
      }
    )

    expect(summary).toEqual({ succeeded: 2, failed: 1 })
    expect(webhookAttempts).toBe(3)
    expect(emailsSent).toEqual(['ops@example.com'])
    expect(sleeps.length).toBeGreaterThanOrEqual(2)

    // Direct testChannel masks botToken on error (both raw and URL-encoded forms)
    const brokenTg = channels[0]
    await expect(
      NotificationService.testChannel(brokenTg.id, 'user-1', {
        telegramFetch: (async (input: RequestInfo | URL) => {
          throw new Error(`Failed POST ${String(input)}`)
        }) as typeof fetch,
        sleep: async () => {}
      })
    ).rejects.toThrow('https://api.telegram.org/bot***/sendMessage')
  })
})
