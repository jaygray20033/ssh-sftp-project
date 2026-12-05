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

import ProvisionService, { buildProvisionPlan, parsePreflightStdout } from './provision.service'

describe('Server Provisioning preflight & dry-run / step runner (X05)', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('parses preflight output, warns when sudo is missing, and always opens custom SSH port before ufw enable', () => {
    const preflight = parsePreflightStdout(
      [
        'OS_ID=ubuntu',
        'OS_PRETTY="Ubuntu 24.04 LTS"',
        'PKG_FAMILY=apt',
        'HAS_PRIV=1',
        'DISK_FREE_MB=12400',
        'HAS_DOCKER=1',
        'HAS_COMPOSE=1',
        'HAS_NGINX=0',
        'HAS_UFW=1',
        'HAS_CERTBOT=0'
      ].join('\n'),
      2222
    )

    expect(preflight.ready).toBe(true)
    expect(preflight.packageFamily).toBe('apt')
    expect(preflight.installed.docker).toBe(true)

    const plan = buildProvisionPlan(preflight, {
      installBaseTools: true,
      installDocker: true,
      installNginx: true,
      configureFirewall: true,
      dryRun: true,
      confirmed: false
    })

    const dockerStep = plan.find((s) => s.id === 'docker')
    expect(dockerStep?.alreadySatisfied).toBe(true)

    const fwStep = plan.find((s) => s.id === 'firewall')
    expect(fwStep?.command).toContain('$SUDO ufw allow 2222/tcp')
    expect(fwStep?.command).toContain('$SUDO ufw allow 22/tcp')
    expect(fwStep?.command).toContain('$SUDO ufw allow 80/tcp')
    expect(fwStep?.command).toContain('$SUDO ufw allow 443/tcp')

    const noPriv = parsePreflightStdout('OS_ID=ubuntu\nPKG_FAMILY=apt\nHAS_PRIV=0\nDISK_FREE_MB=4096\n', 22)
    expect(noPriv.ready).toBe(false)
    expect(noPriv.warnings.length).toBeGreaterThan(0)
  })

  it('supports dry-run without executing install commands and requires confirmed=true for live runs', async () => {
    mockFindHost.mockResolvedValue({
      id: 'host-1',
      name: 'Fresh VPS',
      hostname: '203.0.113.50',
      port: 22,
      hostKeyFingerprint: 'SHA256:fresh'
    })

    const executedCommands: string[] = []
    mockSshConnect.mockResolvedValue({
      removeAllListeners: vi.fn(),
      on: vi.fn(),
      end: vi.fn(),
      exec: (
        cmd: string,
        cb: (err: null, stream: EventEmitter & { stderr: EventEmitter; close: () => void }) => void
      ) => {
        executedCommands.push(cmd)
        const stream = Object.assign(new EventEmitter(), {
          stderr: new EventEmitter(),
          close: () => stream.emit('close')
        })
        cb(null, stream)
        queueMicrotask(() => {
          stream.emit(
            'data',
            Buffer.from(
              'OS_ID=debian\nOS_PRETTY=Debian 12\nPKG_FAMILY=apt\nHAS_PRIV=1\nDISK_FREE_MB=8000\nHAS_DOCKER=0\nHAS_COMPOSE=0\nHAS_NGINX=0\nHAS_UFW=0\nHAS_CERTBOT=0\n',
              'utf8'
            )
          )
          stream.emit('exit', 0)
          stream.emit('close')
        })
      }
    })

    const dryRes = await ProvisionService.run({ id: 'user-1', email: 'ops@example.com' }, 'host-1', {
      installBaseTools: true,
      installDocker: true,
      installNginx: false,
      configureFirewall: true,
      dryRun: true,
      confirmed: false
    })

    expect(dryRes.dryRun).toBe(true)
    expect(dryRes.steps).toHaveLength(3)
    expect(dryRes.steps.every((s) => s.status === 'dry_run')).toBe(true)
    // Only the single read-only preflight probe ran over SSH!
    expect(executedCommands).toHaveLength(1)

    // Live run without confirmed=true is rejected before SSH
    await expect(
      ProvisionService.run({ id: 'user-1', email: 'ops@example.com' }, 'host-1', {
        installBaseTools: true,
        installDocker: false,
        installNginx: false,
        configureFirewall: false,
        dryRun: false,
        confirmed: false
      })
    ).rejects.toBeInstanceOf(BadRequestError)
  })
})
