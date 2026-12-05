import { WebSocket, WebSocketServer } from 'ws'

import env from '@common/config/env'
import logger from '@common/config/logger'
import { TERMINAL_MAX_MESSAGE_BYTES, TerminalCloseCode } from '@common/constants'
import { registerWsUpgradeRoute } from '@common/utils/ws-upgrade'

import TicketService from '@modules/terminal/ticket.service'

import DeployLogHub, { DeployWsFrame } from './deploy-log.hub'
import DeploymentStepRepository from './deployment-step.repository'
import DeploymentRepository from './deployment.repository'

import type { Server } from 'node:http'

export const DEPLOY_LOGS_WS_ROUTE = '/api/v1/deployments/:id/logs'

let gateway: WebSocketServer | undefined
let unregisterRoute: (() => void) | undefined

export const attachDeployLogGateway = (server: Server): void => {
  const wss = new WebSocketServer({ noServer: true, maxPayload: TERMINAL_MAX_MESSAGE_BYTES })
  gateway = wss

  unregisterRoute = registerWsUpgradeRoute(server, DEPLOY_LOGS_WS_ROUTE, (req, socket, head, query, params) => {
    const origin = req.headers.origin
    const ticket = new URLSearchParams(query).get('ticket') ?? ''
    const payload =
      origin && env.CLIENT_ORIGINS.includes(origin) ? TicketService.consumeDeployLogTicket(ticket) : undefined

    wss.handleUpgrade(req, socket, head, (ws) => {
      if (!payload || payload.deploymentId !== params.id) {
        ws.close(TerminalCloseCode.UNAUTHORIZED, 'Invalid ticket or origin')
        return
      }

      void handleDeployLogSocket(ws, payload.deploymentId, payload.userId)
    })
  })

  logger.info(`Deploy log gateway attached at ${DEPLOY_LOGS_WS_ROUTE}`)
}

const handleDeployLogSocket = async (ws: WebSocket, deploymentId: string, userId: string): Promise<void> => {
  try {
    const deployment = await DeploymentRepository.findByIdAndUserId(deploymentId, userId)
    if (!deployment) {
      ws.close(TerminalCloseCode.HOST_NOT_FOUND, 'Deployment not found')
      return
    }

    // 1. Try attaching to an in-memory live / recently finished run first (replays buffered frames + streams live)
    const unsubscribe = DeployLogHub.subscribe(deploymentId, ws)
    if (unsubscribe) {
      ws.on('close', unsubscribe)
      ws.on('error', unsubscribe)
      return
    }

    // 2. Historical / post-F5 fallback: replay stored steps + logExcerpt from DB
    const steps = await DeploymentStepRepository.findByDeploymentId(deploymentId)
    const frames: DeployWsFrame[] = steps.map((s) => ({
      type: 'step',
      step: {
        name: s.name,
        status: s.status,
        order: s.order,
        exitCode: s.exitCode,
        durationMs: s.durationMs
      }
    }))

    if (ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'replay',
          frames,
          logExcerpt: deployment.logExcerpt ?? ''
        } satisfies DeployWsFrame)
      )
      ws.send(
        JSON.stringify({
          type: 'done',
          status: deployment.status
        } satisfies DeployWsFrame)
      )
      ws.close(TerminalCloseCode.NORMAL, 'Replay finished')
    }
  } catch (err) {
    logger.warn({ deploymentId, err }, 'Deploy log WebSocket failed')
    ws.close(TerminalCloseCode.SERVER_ERROR, 'Internal error')
  }
}

export const closeDeployLogGateway = async (): Promise<void> => {
  unregisterRoute?.()
  unregisterRoute = undefined
  const wss = gateway
  gateway = undefined
  if (!wss) return
  await new Promise<void>((resolve) => wss.close(() => resolve()))
}
