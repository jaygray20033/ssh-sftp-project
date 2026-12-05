import { EventEmitter } from 'node:events'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { NotFoundError } from '@common/errors'

const mockFindHost = vi.fn()
vi.mock('@modules/hosts/host.repository', () => ({
  default: {
    findByIdAndUserId: (...args: unknown[]) => mockFindHost(...args)
  }
}))

const mockSshConnect = vi.fn()
vi.mock('@modules/hosts/ssh.service', () => ({
  default: {
    connect: (...args: unknown[]) => mockSshConnect(...args)
  }
}))

const mockGetOwnedSnippet = vi.fn()
vi.mock('@modules/snippets/snippet.service', () => ({
  default: {
    getOwnedSnippet: (...args: unknown[]) => mockGetOwnedSnippet(...args)
  }
}))

import { registerAuditSink, type AuditEventPayload } from '@modules/audit/audit.bus'

import { RunSnippetMultiHostBodySchema } from './dto'
import SnippetRunnerService, { truncateSnippetOutput } from './snippet-runner.service'

const makeMockSshClient = (stdoutText: string, exitCode = 0) => ({
  removeAllListeners: vi.fn(),
  on: vi.fn(),
  end: vi.fn(),
  exec: (
    _cmd: string,
    cb: (err: Error | null, stream: EventEmitter & { stderr: EventEmitter; close: () => void }) => void
  ) => {
    const stream = Object.assign(new EventEmitter(), {
      stderr: new EventEmitter(),
      close: () => {
        stream.emit('close')
      }
    })
    cb(null, stream)
    queueMicrotask(() => {
      if (stdoutText) stream.emit('data', Buffer.from(stdoutText, 'utf8'))
      stream.emit('exit', exitCode)
      stream.emit('close')
    })
  }
})

describe('Multi-host snippet execution (X01)', () => {
  const capturedAudits: AuditEventPayload[] = []

  afterEach(() => {
    registerAuditSink(null)
    capturedAudits.length = 0
    vi.clearAllMocks()
  })

  it('requires explicit confirmation and caps host count & timeout in DTO', () => {
    expect(
      RunSnippetMultiHostBodySchema.safeParse({
        hostIds: ['11111111-2222-4333-8444-555555555555'],
        confirmed: false
      }).success
    ).toBe(false)

    expect(
      RunSnippetMultiHostBodySchema.safeParse({
        hostIds: Array.from({ length: 12 }, (_, i) => `11111111-2222-4333-8444-${String(i).padStart(12, '0')}`),
        confirmed: true
      }).success
    ).toBe(false)

    expect(
      RunSnippetMultiHostBodySchema.safeParse({
        hostIds: ['11111111-2222-4333-8444-555555555555'],
        timeoutSec: 120,
        confirmed: true
      }).success
    ).toBe(false)
  })

  it('runs snippet in parallel across multiple owned hosts, truncates output, and writes audit log', async () => {
    registerAuditSink(async (evt) => {
      capturedAudits.push(evt)
    })

    mockGetOwnedSnippet.mockResolvedValue({
      id: 'snip-1',
      name: 'Uptime check',
      command: 'uptime',
      userId: 'user-1'
    })

    mockFindHost.mockImplementation(async (hostId: string, userId: string) => {
      if (userId !== 'user-1') return null
      if (hostId === 'host-1') {
        return { id: 'host-1', name: 'Web 1', hostname: '10.0.0.1', hostKeyFingerprint: 'SHA256:abc' }
      }
      if (hostId === 'host-2') {
        return { id: 'host-2', name: 'Web 2', hostname: '10.0.0.2', hostKeyFingerprint: 'SHA256:def' }
      }
      return null
    })

    mockSshConnect.mockImplementation(async (host: { id: string }) =>
      host.id === 'host-1' ? makeMockSshClient('up 10 days\n', 0) : makeMockSshClient('', 2)
    )

    const res = await SnippetRunnerService.runAcrossHosts(
      { id: 'user-1', email: 'ops@example.com' },
      'snip-1',
      {
        hostIds: ['host-1', 'host-2'],
        timeoutSec: 15,
        confirmed: true
      },
      '127.0.0.1'
    )

    expect(res.results).toHaveLength(2)
    expect(res.results[0]).toMatchObject({ hostId: 'host-1', ok: true, exitCode: 0, stdout: 'up 10 days\n' })
    expect(res.results[1]).toMatchObject({ hostId: 'host-2', ok: false, exitCode: 2 })

    expect(capturedAudits).toHaveLength(1)
    expect(capturedAudits[0]).toMatchObject({
      action: 'snippet.multi_exec',
      targetId: 'snip-1',
      metadata: {
        hostCount: 2,
        succeededCount: 1,
        failedCount: 1
      }
    })

    const huge = 'x'.repeat(9000)
    expect(truncateSnippetOutput(huge, 8192)).toContain('[... output truncated at 8 KB ...]')
  })

  it('rejects entire batch before running if any host is not owned by the user', async () => {
    mockGetOwnedSnippet.mockResolvedValue({ id: 'snip-1', name: 'Test', command: 'whoami', userId: 'user-1' })
    mockFindHost.mockResolvedValueOnce({
      id: 'host-1',
      name: 'Mine',
      hostname: '1.1.1.1',
      hostKeyFingerprint: 'SHA256:a'
    })
    mockFindHost.mockResolvedValueOnce(null)

    await expect(
      SnippetRunnerService.runAcrossHosts({ id: 'user-1', email: 'ops@example.com' }, 'snip-1', {
        hostIds: ['host-1', 'host-foreign'],
        timeoutSec: 10,
        confirmed: true
      })
    ).rejects.toBeInstanceOf(NotFoundError)

    expect(mockSshConnect).not.toHaveBeenCalled()
  })
})
