import { EventEmitter } from 'node:events'

import { describe, expect, it } from 'vitest'

import { BadRequestError } from '@common/errors'

import TicketService from '@modules/terminal/ticket.service'

import {
  buildLogStreamCommand,
  LineRateLimiter,
  resolveAndVerifyRemoteLogFile,
  validateLogFilePath,
  validateLogUnit
} from './log-whitelist'

import type { Client } from 'ssh2'

const makeMockSshClient = (resolvedOutput: string): Client =>
  ({
    exec: (
      _cmd: string,
      cb: (err: Error | null, stream: EventEmitter & { stderr: EventEmitter; close: () => void }) => void
    ) => {
      const stream = Object.assign(new EventEmitter(), {
        stderr: new EventEmitter(),
        close: () => {}
      })
      cb(null, stream)
      queueMicrotask(() => {
        stream.emit('data', Buffer.from(resolvedOutput, 'utf8'))
        stream.emit('exit', 0)
        stream.emit('close')
      })
    }
  }) as unknown as Client

describe('M09 live log whitelist, symlink guard, rate limiter, and ticket isolation', () => {
  const allowed = ['/var/log', '/var/www']

  it('allows files inside /var/log and /var/www and blocks paths outside or containing ..', () => {
    expect(validateLogFilePath('/var/log/nginx/access.log', allowed)).toBe('/var/log/nginx/access.log')
    expect(validateLogFilePath('/var/www/myapp/logs/pm2-out.log', allowed)).toBe('/var/www/myapp/logs/pm2-out.log')

    for (const forbidden of [
      '/etc/passwd',
      '/root/.ssh/id_rsa',
      '/var/log/../etc/shadow',
      '/var/log/nginx/../../etc/passwd',
      '/var/log',
      '/var/log/',
      'relative/log.txt',
      '/var/log/app\0.log',
      '/var/log/app\n.log'
    ]) {
      expect(() => validateLogFilePath(forbidden, allowed)).toThrow(BadRequestError)
    }
  })

  it('blocks symlinks inside /var/log that resolve outside allowed directories via readlink -f', async () => {
    const okClient = makeMockSshClient('/var/log/nginx/error.log\n')
    await expect(resolveAndVerifyRemoteLogFile(okClient, '/var/log/nginx/error.log', allowed)).resolves.toBe(
      '/var/log/nginx/error.log'
    )

    const escapingSymlinkClient = makeMockSshClient('/etc/shadow\n')
    await expect(
      resolveAndVerifyRemoteLogFile(escapingSymlinkClient, '/var/log/evil-symlink.log', allowed)
    ).rejects.toThrow('escapes allowed')
  })

  it('validates journalctl unit names strictly and quotes arguments safely', () => {
    expect(validateLogUnit('nginx.service')).toBe('nginx.service')
    expect(validateLogUnit('pm2-ubuntu')).toBe('pm2-ubuntu')
    expect(buildLogStreamCommand('journal', 'nginx', 50)).toBe("journalctl -u 'nginx' -n 50 -f --no-pager")
    expect(buildLogStreamCommand('file', '/var/log/nginx/access.log', 100)).toBe(
      "tail -n 100 -f -- '/var/log/nginx/access.log'"
    )

    expect(() => validateLogUnit('nginx; cat /etc/shadow')).toThrow(BadRequestError)
  })

  it('throttles excessive log line rates per second and reports dropped count on next window', () => {
    const limiter = new LineRateLimiter(3)
    expect(limiter.accept(1000)).toEqual({ allow: true, flushedDropped: 0 })
    expect(limiter.accept(1100)).toEqual({ allow: true, flushedDropped: 0 })
    expect(limiter.accept(1200)).toEqual({ allow: true, flushedDropped: 0 })
    // 4th and 5th lines in same second are dropped
    expect(limiter.accept(1300)).toEqual({ allow: false, flushedDropped: 0 })
    expect(limiter.accept(1400)).toEqual({ allow: false, flushedDropped: 0 })
    // Next second resets and reports the 2 dropped lines
    expect(limiter.accept(2000)).toEqual({ allow: true, flushedDropped: 2 })
  })

  it('keeps single-use log tickets isolated from terminal tickets', () => {
    const logTicket = TicketService.issueLogTicket({
      userId: 'user-1',
      hostId: 'host-1',
      source: 'file',
      target: '/var/log/syslog',
      lines: 100
    })
    // Terminal consumer cannot consume a log ticket
    expect(TicketService.consume(logTicket)).toBeUndefined()
    // Log consumer consumes it once and rejects replay
    expect(TicketService.consumeLogTicket(logTicket)).toMatchObject({
      userId: 'user-1',
      target: '/var/log/syslog'
    })
    expect(TicketService.consumeLogTicket(logTicket)).toBeUndefined()
  })
})
