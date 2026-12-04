import { WebSocketServer } from 'ws'

import env from '@common/config/env'
import logger from '@common/config/logger'
import { TERMINAL_MAX_MESSAGE_BYTES, TerminalCloseCode } from '@common/constants'
import { registerWsUpgradeRoute } from '@common/utils/ws-upgrade'

import TicketService from '@modules/terminal/ticket.service'

import { LOG_WS_PATH } from './dto'
import LogStreamSession from './log-stream.session'

import type { Server } from 'node:http'

let gateway: WebSocketServer | undefined
let unregisterRoute: (() => void) | undefined

export const attachLogStreamGateway = (server: Server): void => {
  const wss = new WebSocketServer({ noServer: true, maxPayload: TERMINAL_MAX_MESSAGE_BYTES })
  gateway = wss

  unregisterRoute = registerWsUpgradeRoute(server, LOG_WS_PATH, (req, socket, head, query) => {
    const origin = req.headers.origin
    const ticket = new URLSearchParams(query).get('ticket') ?? ''
    const payload = origin && env.CLIENT_ORIGINS.includes(origin) ? TicketService.consumeLogTicket(ticket) : undefined

    wss.handleUpgrade(req, socket, head, (ws) => {
      if (!payload) {
        ws.close(TerminalCloseCode.UNAUTHORIZED, 'Invalid ticket or origin')
        return
      }
      void new LogStreamSession(ws, payload).start()
    })
  })

  logger.info(`Live log gateway attached at ${LOG_WS_PATH}`)
}

export const closeLogStreamGateway = async (): Promise<void> => {
  LogStreamSession.closeAll()
  unregisterRoute?.()
  unregisterRoute = undefined
  const wss = gateway
  gateway = undefined
  if (!wss) return
  await new Promise<void>((resolve) => wss.close(() => resolve()))
}
