import { Request, Response } from 'express'

import env from '@common/config/env'
import { BadRequestError } from '@common/errors'

import HostService from '@modules/hosts/host.service'
import ProjectRepository from '@modules/projects/project.repository'
import TicketService from '@modules/terminal/ticket.service'

import { CreateLogTicketBody } from './dto'
import { validateLogFilePath, validateLogUnit } from './log-whitelist'

class LogController {
  static async createTicket(req: Request, res: Response) {
    const body = req.body as CreateLogTicketBody
    const host = await HostService.getOwnedHost(body.hostId, req.user!.id)
    if (!host.hostKeyFingerprint) {
      throw new BadRequestError('HOST_KEY_UNVERIFIED: Run a connection test and trust the host key first')
    }

    const hostProjects = await ProjectRepository.findByHostIdAndUserId(host.id, req.user!.id)
    const projectDirs = hostProjects.map((p) => p.deployPath)
    const allowedDirs = [...env.LOG_ALLOWED_DIRS, ...projectDirs]

    const validatedTarget =
      body.source === 'file' ? validateLogFilePath(body.target, allowedDirs) : validateLogUnit(body.target)

    const ticket = TicketService.issueLogTicket({
      userId: req.user!.id,
      hostId: host.id,
      source: body.source,
      target: validatedTarget,
      lines: body.lines,
      extraAllowedDirs: projectDirs
    })

    return res.created({ ticket }, { message: 'Log stream ticket issued successfully' })
  }
}

export default LogController
