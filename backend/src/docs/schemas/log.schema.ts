import { z } from 'zod/v4'

import { registry } from '@docs/registry'

import { CreateLogTicketBodySchema } from '@modules/log-stream/dto'

import { errorResponse, jsonBody, successWrapper, unauthorizedResponse, validationErrorResponse } from './shared'

const security = [{ bearerAuth: [] }]

registry.registerPath({
  method: 'post',
  path: '/logs/tickets',
  tags: ['Logs'],
  summary: 'Issue a one-time WebSocket ticket for live log streaming (journalctl or whitelisted file)',
  security,
  request: jsonBody(CreateLogTicketBodySchema),
  responses: {
    201: {
      description: 'One-time ticket issued (TTL 30s) for /api/v1/logs/ws?ticket=...',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({ ticket: z.string().meta({ example: 'f'.repeat(64) }) }),
            '/logs/tickets',
            201,
            'Log stream ticket issued successfully'
          )
        }
      }
    },
    400: errorResponse(400, 'Disallowed log path, invalid unit, or untrusted host key', 'Bad Request'),
    401: unauthorizedResponse('Missing or invalid access token'),
    404: errorResponse(404, 'Host not found', 'Not Found'),
    422: validationErrorResponse()
  }
})
