import { EventEmitter } from 'node:events'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { BadRequestError } from '@common/errors'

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

import { IssueCertbotBodySchema, NginxConfigParamsSchema } from './dto/nginx.dto'
import NginxService, {
  buildCertbotIssueCommand,
  buildSafeNginxApplyScript,
  checkNginxBalancedBraces
} from './nginx.service'

describe('Nginx & HTTPS management (X03)', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('validates config names, braces, and Certbot arguments strictly', () => {
    expect(NginxConfigParamsSchema.safeParse({ location: 'conf.d', name: '../passwd' }).success).toBe(false)
    expect(NginxConfigParamsSchema.safeParse({ location: 'sites-available', name: 'jobviet.conf' }).success).toBe(true)

    expect(() => checkNginxBalancedBraces('server { listen 80; ')).toThrow(BadRequestError)
    expect(() => checkNginxBalancedBraces('server { listen 80; }')).not.toThrow()

    expect(
      IssueCertbotBodySchema.safeParse({
        domains: ['example.com; rm -rf /'],
        email: 'admin@example.com'
      }).success
    ).toBe(false)

    const certCmd = buildCertbotIssueCommand({
      domains: ['app.example.com'],
      email: 'ops@example.com',
      mode: 'nginx',
      webrootPath: '/var/www/certbot',
      dryRun: true
    })
    expect(certCmd).toContain(
      "certbot --nginx --non-interactive --agree-tos -m 'ops@example.com' -d 'app.example.com' --dry-run"
    )

    const applyScript = buildSafeNginxApplyScript('sites-available', 'app.conf', true, 'tok1')
    expect(applyScript).toContain('$SUDO nginx -t')
    expect(applyScript).toContain('$SUDO cp -p "$BACKUP" "$TARGET"')
  })

  it('restores backup automatically when nginx -t fails and reloads when nginx -t succeeds', async () => {
    mockFindHost.mockResolvedValue({
      id: 'host-1',
      name: 'Prod Web',
      hostname: '203.0.113.10',
      hostKeyFingerprint: 'SHA256:xyz'
    })

    const makeStdinClient = (stdout: string, exitCode: number) => ({
      removeAllListeners: vi.fn(),
      on: vi.fn(),
      end: vi.fn(),
      exec: (
        _cmd: string,
        cb: (
          err: null,
          stream: EventEmitter & { stderr: EventEmitter; end: (b: Buffer) => void; close: () => void }
        ) => void
      ) => {
        const stream = Object.assign(new EventEmitter(), {
          stderr: new EventEmitter(),
          close: () => stream.emit('close'),
          end: () => {
            queueMicrotask(() => {
              stream.emit('data', Buffer.from(stdout, 'utf8'))
              stream.emit('exit', exitCode)
              stream.emit('close')
            })
          }
        })
        cb(null, stream)
      }
    })

    // Case 1: `nginx -t` fails -> exit 42 with rollback marker
    mockSshConnect.mockResolvedValueOnce(
      makeStdinClient('__SHELLDECK_ROLLBACK__\nnginx: [emerg] unknown directive "bad_dir"', 42)
    )
    const failedRes = await NginxService.applyConfig(
      { id: 'user-1', email: 'ops@example.com' },
      'host-1',
      'conf.d',
      'app.conf',
      { content: 'server { bad_dir 1; }', enableSite: true }
    )
    expect(failedRes.applied).toBe(false)
    expect(failedRes.rolledBack).toBe(true)
    expect(failedRes.testOutput).toContain('unknown directive')

    // Case 2: `nginx -t` passes -> applied & reloaded
    mockSshConnect.mockResolvedValueOnce(
      makeStdinClient('__SHELLDECK_APPLIED__:0\nnginx: configuration file /etc/nginx/nginx.conf test is successful', 0)
    )
    const okRes = await NginxService.applyConfig(
      { id: 'user-1', email: 'ops@example.com' },
      'host-1',
      'conf.d',
      'app.conf',
      { content: 'server { listen 80; }', enableSite: true }
    )
    expect(okRes.applied).toBe(true)
    expect(okRes.rolledBack).toBe(false)
    expect(okRes.testOutput).toContain('successful')
  })
})
