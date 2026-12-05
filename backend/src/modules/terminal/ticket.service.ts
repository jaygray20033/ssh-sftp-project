import crypto from 'node:crypto'

import NodeCache from 'node-cache'

import { TERMINAL_TICKET_BYTES, TERMINAL_TICKET_TTL_SECONDS } from '@common/constants'

export type TerminalTicket = {
  userId: string
  hostId: string
}

export type LogStreamTicket = {
  userId: string
  hostId: string
  source: 'file' | 'journal'
  target: string
  lines: number
  extraAllowedDirs?: string[]
}

export type DeployLogTicket = {
  userId: string
  deploymentId: string
}

const tickets = new NodeCache({ stdTTL: TERMINAL_TICKET_TTL_SECONDS, checkperiod: 5, useClones: false })
const logTickets = new NodeCache({ stdTTL: TERMINAL_TICKET_TTL_SECONDS, checkperiod: 5, useClones: false })
const deployLogTickets = new NodeCache({ stdTTL: TERMINAL_TICKET_TTL_SECONDS, checkperiod: 5, useClones: false })

class TicketService {
  static issue(userId: string, hostId: string): string {
    const ticket = crypto.randomBytes(TERMINAL_TICKET_BYTES).toString('hex')
    tickets.set(ticket, { userId, hostId } satisfies TerminalTicket)
    return ticket
  }

  // Single use: the ticket is deleted as soon as it is read.
  static consume(ticket: string): TerminalTicket | undefined {
    const payload = tickets.get<TerminalTicket>(ticket)
    if (!payload) return undefined
    tickets.del(ticket)
    return payload
  }

  static issueLogTicket(payload: LogStreamTicket): string {
    const ticket = crypto.randomBytes(TERMINAL_TICKET_BYTES).toString('hex')
    logTickets.set(ticket, payload)
    return ticket
  }

  static consumeLogTicket(ticket: string): LogStreamTicket | undefined {
    const payload = logTickets.get<LogStreamTicket>(ticket)
    if (!payload) return undefined
    logTickets.del(ticket)
    return payload
  }

  static issueDeployLogTicket(userId: string, deploymentId: string): string {
    const ticket = crypto.randomBytes(TERMINAL_TICKET_BYTES).toString('hex')
    deployLogTickets.set(ticket, { userId, deploymentId } satisfies DeployLogTicket)
    return ticket
  }

  static consumeDeployLogTicket(ticket: string): DeployLogTicket | undefined {
    const payload = deployLogTickets.get<DeployLogTicket>(ticket)
    if (!payload) return undefined
    deployLogTickets.del(ticket)
    return payload
  }
}

export default TicketService
