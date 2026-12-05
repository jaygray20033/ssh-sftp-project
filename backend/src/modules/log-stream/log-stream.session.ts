import { StringDecoder } from 'node:string_decoder'

import { WebSocket } from 'ws'

import env from '@common/config/env'
import logger from '@common/config/logger'
import { TERMINAL_PING_INTERVAL_MS, TerminalCloseCode } from '@common/constants'
import { BadRequestError, NotFoundError } from '@common/errors'

import HostService from '@modules/hosts/host.service'
import SshService, { SshError } from '@modules/hosts/ssh.service'
import type { LogStreamTicket } from '@modules/terminal/ticket.service'

import { buildLogStreamCommand, LineRateLimiter, resolveAndVerifyRemoteLogFile, validateLogUnit } from './log-whitelist'

import type { Client, ClientChannel } from 'ssh2'

export type LogServerMessage =
  | { type: 'ready'; source: 'file' | 'journal'; target: string }
  | { type: 'line'; data: string }
  | { type: 'throttled'; dropped: number }
  | { type: 'error'; code: string; message: string }
  | { type: 'closed'; reason: string }

class LogStreamSession {
  private static readonly activeSessions = new Set<LogStreamSession>()

  private client?: Client
  private stream?: ClientChannel
  private closed = false
  private alive = true
  private maxDurationTimer?: NodeJS.Timeout
  private pingTimer?: NodeJS.Timeout
  private remainder = ''
  private readonly decoder = new StringDecoder('utf8')
  private readonly limiter = new LineRateLimiter(env.LOG_STREAM_MAX_LINES_PER_SEC)

  constructor(
    private readonly ws: WebSocket,
    private readonly ticket: LogStreamTicket
  ) {}

  static closeAll(): void {
    for (const s of [...this.activeSessions]) {
      s.close('Server shutting down', TerminalCloseCode.NORMAL)
    }
  }

  async start(): Promise<void> {
    LogStreamSession.activeSessions.add(this)

    this.ws.on('pong', () => (this.alive = true))
    this.ws.on('close', () => this.close('Client disconnected', TerminalCloseCode.NORMAL))
    this.ws.on('error', () => this.close('WebSocket error', TerminalCloseCode.SERVER_ERROR))

    this.pingTimer = setInterval(() => {
      if (!this.alive) {
        this.close('Connection lost', TerminalCloseCode.NORMAL)
        return
      }
      this.alive = false
      this.ws.ping()
    }, TERMINAL_PING_INTERVAL_MS)
    this.pingTimer.unref()

    this.maxDurationTimer = setTimeout(() => {
      this.close('Max stream duration reached', TerminalCloseCode.NORMAL)
    }, env.LOG_STREAM_MAX_MINUTES * 60_000)
    this.maxDurationTimer.unref()

    try {
      const host = await HostService.getOwnedHost(this.ticket.hostId, this.ticket.userId)
      if (this.closed) return
      if (!host.hostKeyFingerprint) {
        this.fail('HOST_KEY_UNVERIFIED', 'Trust the host key first', TerminalCloseCode.NORMAL)
        return
      }

      const client = await SshService.connect(host)
      if (this.closed) {
        client.end()
        return
      }
      this.client = client
      client.on('error', (err) => {
        logger.warn({ hostId: host.id, err: err.message }, 'Log stream SSH error')
        this.close('SSH connection error', TerminalCloseCode.SERVER_ERROR)
      })
      client.on('close', () => this.close('SSH connection closed', TerminalCloseCode.NORMAL))

      const allowedDirs = this.ticket.extraAllowedDirs
        ? [...env.LOG_ALLOWED_DIRS, ...this.ticket.extraAllowedDirs]
        : env.LOG_ALLOWED_DIRS
      const verifiedTarget =
        this.ticket.source === 'file'
          ? await resolveAndVerifyRemoteLogFile(client, this.ticket.target, allowedDirs)
          : validateLogUnit(this.ticket.target)

      if (this.closed) return

      const cmd = buildLogStreamCommand(this.ticket.source, verifiedTarget, this.ticket.lines)

      client.exec(cmd, (err, execChannel) => {
        if (this.closed) return
        if (err) {
          this.fail('EXEC_FAILED', 'Could not start log stream', TerminalCloseCode.SERVER_ERROR)
          return
        }
        this.stream = execChannel
        this.send({ type: 'ready', source: this.ticket.source, target: verifiedTarget })

        const onChunk = (chunk: Buffer) => this.pushChunk(this.decoder.write(chunk))
        execChannel.on('data', onChunk)
        execChannel.stderr.on('data', onChunk)
        execChannel.on('close', () => this.close('Log stream ended', TerminalCloseCode.NORMAL))
        execChannel.on('error', () => this.close('Log stream error', TerminalCloseCode.SERVER_ERROR))
      })
    } catch (err) {
      if (this.closed) return
      if (err instanceof NotFoundError) {
        this.fail('HOST_NOT_FOUND', 'Host not found', TerminalCloseCode.HOST_NOT_FOUND)
        return
      }
      if (err instanceof BadRequestError) {
        this.fail('LOG_PATH_FORBIDDEN', err.message, TerminalCloseCode.NORMAL)
        return
      }
      if (err instanceof SshError) {
        this.fail(err.code, err.message, TerminalCloseCode.NORMAL)
        return
      }
      logger.error({ err, hostId: this.ticket.hostId }, 'Failed to open live log stream')
      this.fail('INTERNAL_ERROR', 'Could not start log stream', TerminalCloseCode.SERVER_ERROR)
    }
  }

  private pushChunk(text: string): void {
    if (this.closed) return
    this.remainder += text
    const parts = this.remainder.split(/\r?\n/)
    this.remainder = parts.pop() ?? ''

    for (const rawLine of parts) {
      const { allow, flushedDropped } = this.limiter.accept()
      if (flushedDropped > 0) {
        this.send({ type: 'throttled', dropped: flushedDropped })
      }
      if (allow) {
        this.send({ type: 'line', data: rawLine.slice(0, 8192) })
      }
    }
  }

  private send(msg: LogServerMessage): void {
    if (this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg))
    }
  }

  private fail(code: string, message: string, closeCode: number): void {
    this.send({ type: 'error', code, message })
    this.close(message, closeCode)
  }

  private close(reason: string, closeCode: number): void {
    if (this.closed) return
    this.closed = true
    LogStreamSession.activeSessions.delete(this)

    clearTimeout(this.maxDurationTimer)
    clearInterval(this.pingTimer)

    if (this.stream) {
      this.stream.removeAllListeners()
      this.stream.stderr.removeAllListeners()
      this.stream.on('error', () => {})
      try {
        this.stream.close()
      } catch {
        // ignore
      }
    }

    if (this.client) {
      this.client.removeAllListeners()
      this.client.on('error', () => {})
      this.client.end()
    }

    this.send({ type: 'closed', reason })
    this.ws.close(closeCode, reason)
  }
}

export default LogStreamSession
