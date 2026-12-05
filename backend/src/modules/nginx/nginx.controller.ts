import {
  NginxConfigParamsSchema,
  type IssueCertbotBody,
  type RenewCertbotBody,
  type SaveNginxConfigBody
} from './dto/nginx.dto'
import NginxService from './nginx.service'

import type { Request, Response } from 'express'

class NginxController {
  static async listConfigs(req: Request, res: Response): Promise<void> {
    const overview = await NginxService.listConfigs(req.user!.id, String(req.params.id))
    res.ok(overview)
  }

  static async readConfig(req: Request, res: Response): Promise<void> {
    const { location, name } = NginxConfigParamsSchema.parse({
      location: req.params.location,
      name: req.params.name
    })
    const config = await NginxService.readConfig(req.user!.id, String(req.params.id), location, name)
    res.ok(config)
  }

  static async applyConfig(req: Request, res: Response): Promise<void> {
    const { location, name } = NginxConfigParamsSchema.parse({
      location: req.params.location,
      name: req.params.name
    })
    const result = await NginxService.applyConfig(
      req.user!,
      String(req.params.id),
      location,
      name,
      req.body as SaveNginxConfigBody,
      req.ip
    )
    res.ok(result, {
      message: result.applied
        ? 'Nginx configuration verified and reloaded'
        : 'nginx -t failed; restored previous configuration'
    })
  }

  static async issueCertbot(req: Request, res: Response): Promise<void> {
    const result = await NginxService.issueCertificate(
      req.user!,
      String(req.params.id),
      req.body as IssueCertbotBody,
      req.ip
    )
    res.ok(result)
  }

  static async renewCertbot(req: Request, res: Response): Promise<void> {
    const result = await NginxService.renewCertificates(
      req.user!,
      String(req.params.id),
      req.body as RenewCertbotBody,
      req.ip
    )
    res.ok(result)
  }
}

export default NginxController
