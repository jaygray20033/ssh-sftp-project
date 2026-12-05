import { Router } from 'express'

import { AuthMiddleware, validateBody } from '@common/middlewares'

import { IssueCertbotBodySchema, RenewCertbotBodySchema, SaveNginxConfigBodySchema } from './dto/nginx.dto'
import NginxController from './nginx.controller'

const router = Router()

router.get('/:id/nginx/configs', NginxController.listConfigs)
router.get('/:id/nginx/configs/:location/:name', NginxController.readConfig)
router.put(
  '/:id/nginx/configs/:location/:name',
  AuthMiddleware.requireOperator,
  validateBody(SaveNginxConfigBodySchema),
  NginxController.applyConfig
)
router.post(
  '/:id/nginx/certbot/issue',
  AuthMiddleware.requireOperator,
  validateBody(IssueCertbotBodySchema),
  NginxController.issueCertbot
)
router.post(
  '/:id/nginx/certbot/renew',
  AuthMiddleware.requireOperator,
  validateBody(RenewCertbotBodySchema),
  NginxController.renewCertbot
)

export default router
