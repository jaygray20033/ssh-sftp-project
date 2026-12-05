import ProvisionService from './provision.service'

import type { RunProvisionBody } from './dto/provision.dto'
import type { Request, Response } from 'express'

class ProvisionController {
  static async preflight(req: Request, res: Response): Promise<void> {
    const report = await ProvisionService.preflight(req.user!.id, String(req.params.id))
    res.ok(report)
  }

  static async run(req: Request, res: Response): Promise<void> {
    const result = await ProvisionService.run(req.user!, String(req.params.id), req.body as RunProvisionBody, req.ip)
    res.ok(result, {
      message: result.dryRun
        ? 'Dry-run plan generated'
        : result.ok
          ? 'Server provisioned successfully'
          : 'Provisioning stopped on error'
    })
  }
}

export default ProvisionController
