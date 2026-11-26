import { EventEmitter } from 'node:events'

import { describe, expect, it, vi } from 'vitest'

import { execStream } from './ssh-exec-stream'

// Minimal stand-in for an ssh2 exec stream: data/exit/close events + close().
const makeClient = () => {
  let stream: (EventEmitter & { stderr: EventEmitter; close: () => void }) | undefined
  const client = {
    exec: (_cmd: string, cb: (err: null, stream: unknown) => void) => {
      stream = Object.assign(new EventEmitter(), {
        stderr: new EventEmitter(),
        close: vi.fn(() => stream?.emit('close'))
      })
      // Synchronous callback: ssh2 calls back asynchronously, the tests only need the ordering.
      cb(null, stream)
    }
  }
  return { client, stream: () => stream! }
}

describe('execStream', () => {
  it('streams stdout and stderr and reports the exit code', async () => {
    const { client, stream } = makeClient()
    const out: string[] = []
    const err: string[] = []
    const done = execStream(client as never, 'ls -l', { onStdout: (c) => out.push(c), onStderr: (c) => err.push(c) })

    const s = stream()
    s.emit('data', Buffer.from('hello '))
    s.stderr.emit('data', Buffer.from('oops'))
    s.emit('data', Buffer.from('world'))
    s.emit('exit', 0)
    s.emit('close')

    const result = await done
    expect(result).toEqual({ stdout: 'hello world', stderr: 'oops', exitCode: 0, interrupted: false })
    expect(out.join('')).toBe('hello world')
    expect(err.join('')).toBe('oops')
  })

  it('finishes with exitCode null when the channel dies without an exit event', async () => {
    const { client, stream } = makeClient()
    const done = execStream(client as never, 'cmd')
    const s = stream()
    s.emit('data', Buffer.from('partial'))
    s.emit('close')

    const result = await done
    expect(result.exitCode).toBeNull()
    expect(result.stdout).toBe('partial')
  })

  it('ends the command when the timeout fires', async () => {
    const { client, stream } = makeClient()
    const done = execStream(client as never, 'sleep 999', { timeoutMs: 30 })
    const s = stream()
    s.emit('data', Buffer.from('started'))
    s.emit('exit', null) // stays open: close only happens via our timeout

    const result = await done
    expect(result.interrupted).toBe(true)
    expect(result.stdout).toBe('started')
    expect(stream().close).toHaveBeenCalled()
  })

  it('ends the command when the abort signal fires', async () => {
    const { client, stream } = makeClient()
    const controller = new AbortController()
    const done = execStream(client as never, 'sleep 999', { signal: controller.signal })
    const s = stream()
    s.emit('exit', null)

    controller.abort()

    const result = await done
    expect(result.interrupted).toBe(true)
    expect(stream().close).toHaveBeenCalled()
  })

  it('resolves interrupted when the connection errors before exec', async () => {
    const client = {
      exec: (_cmd: string, cb: (err: Error) => void) => cb(new Error('connection lost'))
    }
    const result = await execStream(client as never, 'cmd')
    expect(result.interrupted).toBe(true)
    expect(result.stdout).toBe('')
  })
})
