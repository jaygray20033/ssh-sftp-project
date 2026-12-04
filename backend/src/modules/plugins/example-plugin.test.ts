import http from 'node:http'
import path from 'node:path'

import { Router } from 'express'
import { describe, expect, it, vi } from 'vitest'

import HostHealthService from '@modules/hosts/host-health.service'
import HostHealthStore from '@modules/hosts/host-health.store'

import PluginService from './plugin.service'

vi.mock('@modules/hosts/host.repository', () => ({ default: { findAll: vi.fn(async () => []) } }))

/** Loads the sample plugin shipped in the repository and checks the webhook payloads it sends. */
describe('plugins/example-webhook', () => {
  it('POSTs session start and session end events', async () => {
    const received: Record<string, string>[] = []
    const sink = http.createServer((req, res) => {
      let body = ''
      req.on('data', (chunk) => (body += chunk))
      req.on('end', () => {
        received.push(JSON.parse(body) as Record<string, string>)
        res.writeHead(200)
        res.end('ok')
      })
    })
    await new Promise<void>((resolve) => sink.listen(0, '127.0.0.1', resolve))
    const { port } = sink.address() as { port: number }
    process.env.EXAMPLE_WEBHOOK_URL = `http://127.0.0.1:${port}`

    const pluginsDir = path.resolve(__dirname, '../../../../plugins')
    expect(PluginService.load(pluginsDir).map((plugin) => plugin.name)).toContain('example-webhook')

    const ctx = { userId: 'user-1', sessionId: 'log-1', hostLabel: 'vps-com' }
    await PluginService.emitSessionStart({ ...ctx, startedAt: '2026-01-01T10:00:00.000Z' })
    await PluginService.emitSessionEnd({ ...ctx, endedAt: '2026-01-01T10:05:00.000Z', reason: 'Idle timeout' })

    sink.close()
    delete process.env.EXAMPLE_WEBHOOK_URL

    expect(received.map((event) => event.event)).toEqual(['session:start', 'session:end'])
    expect(received[0]).toMatchObject({ event: 'session:start', userId: 'user-1', hostLabel: 'vps-com' })
    expect(received[1]).toMatchObject({ event: 'session:end', sessionId: 'log-1', reason: 'Idle timeout' })
  })

  it('records host:down, host:up and alert events when host status or alert state changes', async () => {
    delete process.env.EXAMPLE_WEBHOOK_URL
    const pluginsDir = path.resolve(__dirname, '../../../../plugins')
    const [loaded] = PluginService.load(pluginsDir).filter((p) => p.name === 'example-webhook')
    expect(loaded).toBeDefined()

    const subRouter = Router()
    ;(loaded.hooks.registerRoutes as (r: Router) => void)(subRouter)

    HostHealthStore.clear('host-m07')
    HostHealthService.recordResult('host-m07', false, 'staging-web')
    HostHealthService.recordResult('host-m07', true, 'staging-web')
    await PluginService.emitAlert({
      hostLabel: 'staging-web',
      metric: 'cpu',
      value: 96.4,
      state: 'firing',
      at: '2026-12-04T12:00:00.000Z'
    })

    await new Promise((r) => setTimeout(r, 20))

    let payload: { events: Record<string, unknown>[] } | undefined
    const layer = (
      subRouter as unknown as {
        stack: Array<{ handle: (req: unknown, res: unknown, next: () => void) => void }>
      }
    ).stack[0]
    layer.handle(
      { method: 'GET', url: '/events', path: '/events' },
      { json: (body: { events: Record<string, unknown>[] }) => (payload = body) },
      () => {}
    )

    const recent = (payload?.events ?? []).slice(-3)
    expect(recent.map((e) => e.event)).toEqual(['host:down', 'host:up', 'alert'])
    expect(recent[0]).toMatchObject({ event: 'host:down', hostLabel: 'staging-web', state: 'down' })
    expect(recent[1]).toMatchObject({ event: 'host:up', hostLabel: 'staging-web', state: 'up' })
    expect(recent[2]).toMatchObject({ event: 'alert', hostLabel: 'staging-web', metric: 'cpu', value: 96.4 })
  })
})
