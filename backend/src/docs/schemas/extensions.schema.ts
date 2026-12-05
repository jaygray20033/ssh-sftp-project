import { z } from 'zod/v4'

import { registry } from '@docs/registry'

import { ListAuditLogsQuerySchema } from '@modules/audit/dto/audit.dto'
import { CreateCronJobBodySchema } from '@modules/cron/dto/cron.dto'
import { IssueCertbotBodySchema, RenewCertbotBodySchema, SaveNginxConfigBodySchema } from '@modules/nginx/dto/nginx.dto'
import { RunProvisionBodySchema } from '@modules/provision/dto/provision.dto'
import { RunSnippetMultiHostBodySchema } from '@modules/snippets/dto'

import { forbiddenResponse, jsonBody, successWrapper, unauthorizedResponse } from './shared'

registry.registerPath({
  method: 'post',
  path: '/snippets/{id}/run',
  tags: ['Snippets'],
  summary: 'Execute a saved snippet in parallel across multiple hosts (X01)',
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ id: z.uuid() }),
    ...jsonBody(RunSnippetMultiHostBodySchema)
  },
  responses: {
    200: {
      description: 'Per-host snippet execution results',
      content: {
        'application/json': {
          schema: successWrapper(z.record(z.string(), z.unknown()), '/api/v1/snippets/{id}/run')
        }
      }
    },
    401: unauthorizedResponse(),
    403: forbiddenResponse()
  }
})

registry.registerPath({
  method: 'get',
  path: '/audit-logs',
  tags: ['Audit & Roles'],
  summary: 'List sensitive operational audit logs (X02)',
  security: [{ bearerAuth: [] }],
  request: { query: ListAuditLogsQuerySchema },
  responses: {
    200: {
      description: 'Paginated audit log entries',
      content: {
        'application/json': {
          schema: successWrapper(z.record(z.string(), z.unknown()), '/api/v1/audit-logs')
        }
      }
    },
    401: unauthorizedResponse(),
    403: forbiddenResponse()
  }
})

registry.registerPath({
  method: 'get',
  path: '/hosts/{id}/nginx/configs',
  tags: ['Nginx & HTTPS'],
  summary: 'List Nginx configuration files and status on host (X03)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.uuid() }) },
  responses: {
    200: {
      description: 'Nginx status and sites',
      content: {
        'application/json': {
          schema: successWrapper(z.record(z.string(), z.unknown()), '/api/v1/hosts/{id}/nginx/configs')
        }
      }
    },
    401: unauthorizedResponse()
  }
})

registry.registerPath({
  method: 'put',
  path: '/hosts/{id}/nginx/configs/{location}/{name}',
  tags: ['Nginx & HTTPS'],
  summary: 'Test Nginx config with nginx -t and apply or auto-restore backup (X03)',
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ id: z.uuid(), location: z.enum(['conf.d', 'sites-available']), name: z.string() }),
    ...jsonBody(SaveNginxConfigBodySchema)
  },
  responses: {
    200: {
      description: 'Nginx test & reload result',
      content: {
        'application/json': {
          schema: successWrapper(
            z.record(z.string(), z.unknown()),
            '/api/v1/hosts/{id}/nginx/configs/{location}/{name}'
          )
        }
      }
    },
    401: unauthorizedResponse(),
    403: forbiddenResponse()
  }
})

registry.registerPath({
  method: 'post',
  path: '/hosts/{id}/nginx/certbot/issue',
  tags: ['Nginx & HTTPS'],
  summary: "Issue Let's Encrypt TLS certificate via Certbot (X03)",
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ id: z.uuid() }),
    ...jsonBody(IssueCertbotBodySchema)
  },
  responses: {
    200: {
      description: 'Certbot execution result',
      content: {
        'application/json': {
          schema: successWrapper(z.record(z.string(), z.unknown()), '/api/v1/hosts/{id}/nginx/certbot/issue')
        }
      }
    },
    401: unauthorizedResponse(),
    403: forbiddenResponse()
  }
})

registry.registerPath({
  method: 'post',
  path: '/hosts/{id}/nginx/certbot/renew',
  tags: ['Nginx & HTTPS'],
  summary: "Renew Let's Encrypt TLS certificates via Certbot (X03)",
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ id: z.uuid() }),
    ...jsonBody(RenewCertbotBodySchema)
  },
  responses: {
    200: {
      description: 'Certbot renew result',
      content: {
        'application/json': {
          schema: successWrapper(z.record(z.string(), z.unknown()), '/api/v1/hosts/{id}/nginx/certbot/renew')
        }
      }
    },
    401: unauthorizedResponse(),
    403: forbiddenResponse()
  }
})

registry.registerPath({
  method: 'get',
  path: '/hosts/{id}/cron',
  tags: ['Cron Jobs'],
  summary: 'List user crontab jobs on host (X04)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.uuid() }) },
  responses: {
    200: {
      description: 'Parsed crontab jobs',
      content: {
        'application/json': {
          schema: successWrapper(z.record(z.string(), z.unknown()), '/api/v1/hosts/{id}/cron')
        }
      }
    },
    401: unauthorizedResponse()
  }
})

registry.registerPath({
  method: 'post',
  path: '/hosts/{id}/cron',
  tags: ['Cron Jobs'],
  summary: 'Add a validated cron job to host crontab (X04)',
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ id: z.uuid() }),
    ...jsonBody(CreateCronJobBodySchema)
  },
  responses: {
    201: {
      description: 'Updated crontab jobs',
      content: {
        'application/json': {
          schema: successWrapper(z.record(z.string(), z.unknown()), '/api/v1/hosts/{id}/cron', 201)
        }
      }
    },
    401: unauthorizedResponse(),
    403: forbiddenResponse()
  }
})

registry.registerPath({
  method: 'get',
  path: '/hosts/{id}/provision/preflight',
  tags: ['Server Provisioning'],
  summary: 'Run pre-flight checks (OS, sudo, disk, installed tools) on host (X05)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.uuid() }) },
  responses: {
    200: {
      description: 'Pre-flight report',
      content: {
        'application/json': {
          schema: successWrapper(z.record(z.string(), z.unknown()), '/api/v1/hosts/{id}/provision/preflight')
        }
      }
    },
    401: unauthorizedResponse()
  }
})

registry.registerPath({
  method: 'post',
  path: '/hosts/{id}/provision/run',
  tags: ['Server Provisioning'],
  summary: 'Run step-by-step server provisioning or dry-run plan (X05)',
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ id: z.uuid() }),
    ...jsonBody(RunProvisionBodySchema)
  },
  responses: {
    200: {
      description: 'Step-by-step provisioning results',
      content: {
        'application/json': {
          schema: successWrapper(z.record(z.string(), z.unknown()), '/api/v1/hosts/{id}/provision/run')
        }
      }
    },
    401: unauthorizedResponse(),
    403: forbiddenResponse()
  }
})
