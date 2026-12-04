import { Request, Response } from 'express'

import { ServiceUnitQuerySchema } from './dto'
import SystemService from './system.service'

class SystemController {
  static async getSnapshot(req: Request, res: Response) {
    const snapshot = await SystemService.getSnapshot(req.params.id as string, req.user!.id)
    return res.ok(snapshot, { message: 'System snapshot retrieved successfully' })
  }

  static async getProcesses(req: Request, res: Response) {
    const processes = await SystemService.getProcesses(req.params.id as string, req.user!.id)
    return res.ok({ processes }, { message: 'Processes retrieved successfully' })
  }

  static async getPorts(req: Request, res: Response) {
    const ports = await SystemService.getListeningPorts(req.params.id as string, req.user!.id)
    return res.ok({ ports }, { message: 'Listening ports retrieved successfully' })
  }

  static async getContainers(req: Request, res: Response) {
    const docker = await SystemService.getContainers(req.params.id as string, req.user!.id)
    return res.ok(docker, { message: 'Docker containers retrieved successfully' })
  }

  static async getServiceStatus(req: Request, res: Response) {
    const { unit } = ServiceUnitQuerySchema.parse(req.query)
    const service = await SystemService.getServiceStatus(req.params.id as string, req.user!.id, unit)
    return res.ok({ service }, { message: 'Service status retrieved successfully' })
  }
}

export default SystemController
