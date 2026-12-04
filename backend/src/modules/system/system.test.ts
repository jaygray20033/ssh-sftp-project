import { describe, expect, it, vi } from 'vitest'

import { BadRequestError, NotFoundError } from '@common/errors'

import HostService from '@modules/hosts/host.service'
import SshService from '@modules/hosts/ssh.service'

import type { Host } from '@entities/host.entity'

import { ServiceUnitQuerySchema } from './dto'
import {
  parseContainers,
  parseListeningPorts,
  parseProcesses,
  parseServiceStatus,
  parseSnapshot
} from './system.parser'
import SystemService, { buildServiceStatusCommand } from './system.service'

vi.mock('@modules/hosts/host.service', () => ({ default: { getOwnedHost: vi.fn() } }))
vi.mock('@modules/hosts/ssh.service', () => ({ default: { connect: vi.fn() } }))

describe('M08 system parser & strict unit whitelist', () => {
  it('parses GNU ps, ss -ltn, and docker ps snapshot output', () => {
    const raw = [
      '===PS===',
      '  PID USER     %CPU %MEM COMMAND',
      '  901 root     12.5  3.1 node',
      '  412 nginx     0.8  0.4 nginx',
      '===SS===',
      'State  Recv-Q Send-Q Local Address:Port  Peer Address:Port',
      'LISTEN 0      511    0.0.0.0:80          0.0.0.0:*',
      'LISTEN 0      128    [::]:22             [::]:*',
      '===DOCKER===',
      'abcdef1234567890\tweb\tnginx:alpine\tUp 3 hours\t0.0.0.0:80->80/tcp'
    ].join('\n')

    const snap = parseSnapshot(raw)
    expect(snap.processes).toEqual([
      { pid: 901, user: 'root', cpuPercent: 12.5, memPercent: 3.1, command: 'node' },
      { pid: 412, user: 'nginx', cpuPercent: 0.8, memPercent: 0.4, command: 'nginx' }
    ])
    expect(snap.ports).toEqual([
      { proto: 'tcp', state: 'LISTEN', localAddress: '0.0.0.0:80', port: 80, peerAddress: '0.0.0.0:*' },
      { proto: 'tcp', state: 'LISTEN', localAddress: '[::]:22', port: 22, peerAddress: '[::]:*' }
    ])
    expect(snap.docker).toEqual({
      available: true,
      containers: [
        {
          id: 'abcdef123456',
          name: 'web',
          image: 'nginx:alpine',
          status: 'Up 3 hours',
          ports: '0.0.0.0:80->80/tcp'
        }
      ]
    })
  })

  it('supports BusyBox ps fallback and unavailable docker / systemctl gracefully', () => {
    const busyboxPs = 'PID   USER     COMMAND\n1     root     /init\n42    dev      sshd: dev@pts/0'
    expect(parseProcesses(busyboxPs)).toEqual([
      { pid: 1, user: 'root', cpuPercent: null, memPercent: null, command: '/init' },
      { pid: 42, user: 'dev', cpuPercent: null, memPercent: null, command: 'sshd: dev@pts/0' }
    ])
    expect(
      parseListeningPorts(
        'Proto Recv-Q Send-Q Local Address Foreign Address State\ntcp 0 0 0.0.0.0:2222 0.0.0.0:* LISTEN'
      )
    ).toEqual([{ proto: 'tcp', state: 'LISTEN', localAddress: '0.0.0.0:2222', port: 2222, peerAddress: '0.0.0.0:*' }])
    expect(parseContainers('__NO_DOCKER__\n')).toEqual({ available: false, containers: [] })
    expect(parseServiceStatus('nginx', '__NO_SYSTEMCTL__\n')).toEqual({
      unit: 'nginx',
      status: 'unavailable',
      active: false,
      available: false
    })
  })

  it('accepts valid systemd unit names and rejects shell metacharacters or path traversal', () => {
    for (const valid of ['nginx', 'nginx.service', 'ssh@10-0-0-1.service', 'pm2-ubuntu', 'postgresql@16-main']) {
      expect(ServiceUnitQuerySchema.safeParse({ unit: valid }).success).toBe(true)
      expect(buildServiceStatusCommand(valid)).toContain('systemctl is-active --')
    }

    for (const malicious of [
      'nginx; id',
      'nginx && whoami',
      '$(uname -a)',
      '`id`',
      '../etc/passwd',
      'foo..bar',
      '-flag-injection',
      'unit/with/slash',
      'unit with space',
      'nginx\nid'
    ]) {
      expect(ServiceUnitQuerySchema.safeParse({ unit: malicious }).success).toBe(false)
      expect(() => buildServiceStatusCommand(malicious)).toThrow(BadRequestError)
    }
  })

  it('enforces host ownership and trusted host key before connecting over SSH', async () => {
    vi.mocked(HostService.getOwnedHost).mockRejectedValueOnce(new NotFoundError('Host not found'))
    await expect(SystemService.getSnapshot('host-1', 'other-user')).rejects.toBeInstanceOf(NotFoundError)

    vi.mocked(HostService.getOwnedHost).mockResolvedValueOnce({
      id: 'host-1',
      userId: 'user-1',
      hostKeyFingerprint: null
    } as Host)
    await expect(SystemService.getSnapshot('host-1', 'user-1')).rejects.toThrow('HOST_KEY_UNVERIFIED')
    expect(SshService.connect).not.toHaveBeenCalled()
  })
})
