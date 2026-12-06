import { OpenApiGeneratorV3 } from '@asteasolutions/zod-to-openapi'

import { registry } from './registry'
import './extend-zod'

import './schemas/auth.schema'
import './schemas/user.schema'
import './schemas/host.schema'
import './schemas/metrics.schema'
import './schemas/alert.schema'
import './schemas/notification.schema'
import './schemas/http-monitor.schema'
import './schemas/session.schema'
import './schemas/sftp.schema'
import './schemas/system.schema'
import './schemas/snippet.schema'
import './schemas/terminal.schema'
import './schemas/log.schema'
import './schemas/deploy.schema'
import './schemas/generator.schema'
import './schemas/extensions.schema'
import './schemas/workflow.schema'

export function buildOpenAPIDocument() {
  const generator = new OpenApiGeneratorV3(registry.definitions)

  return generator.generateDocument({
    openapi: '3.0.0',
    info: {
      title: 'ShellDeck API',
      version: '1.0.0',
      description: 'ShellDeck REST API: SSH & SFTP in your browser.'
    },
    servers: [{ url: '/api/v1', description: 'API v1' }]
  })
}
