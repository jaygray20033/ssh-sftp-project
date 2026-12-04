import { z } from 'zod/v4'

import { registry } from '@docs/registry'

import { CreateHttpMonitorBodySchema, UpdateHttpMonitorBodySchema } from '@modules/http-monitors/dto'

import { errorResponse, jsonBody, successWrapper, unauthorizedResponse, validationErrorResponse } from './shared'

const uuidExample = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'

const HttpMonitorSchema = registry.register(
  'HttpMonitor',
  z.object({
    id: z.uuid().meta({ example: uuidExample }),
    name: z.string().meta({ example: 'Trang chủ' }),
    url: z.string().meta({ example: 'https://example.com' }),
    intervalSec: z.number().meta({ example: 60 }),
    expectedStatus: z.number().meta({ example: 200 }),
    timeoutMs: z.number().meta({ example: 5000 }),
    slowThresholdMs: z.number().meta({ example: 2000 }),
    enabled: z.boolean().meta({ example: true }),
    lastStatus: z.enum(['up', 'down', 'unknown']).meta({ example: 'up' }),
    statusCode: z.number().nullable().meta({ example: 200 }),
    responseMs: z.number().nullable().meta({ example: 145 }),
    sslExpiresAt: z.iso.datetime().nullable().meta({ example: '2027-03-01T00:00:00.000Z' }),
    sslDaysRemaining: z.number().nullable().meta({ example: 86 }),
    lastError: z.string().nullable().meta({ example: null }),
    lastCheckedAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime()
  })
)

const security = [{ bearerAuth: [] }]
const idParam = z.object({ id: z.uuid().meta({ example: uuidExample }) })
const notFound = errorResponse(404, 'HTTP monitor not found', 'Not Found')

registry.registerPath({
  method: 'get',
  path: '/http-monitors',
  tags: ['Websites'],
  summary: 'List HTTP & SSL website monitors',
  security,
  responses: {
    200: {
      description: 'HTTP monitors of the current user',
      content: {
        'application/json': {
          schema: successWrapper(z.object({ monitors: z.array(HttpMonitorSchema) }), '/http-monitors', 200, 'OK')
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token')
  }
})

registry.registerPath({
  method: 'post',
  path: '/http-monitors',
  tags: ['Websites'],
  summary: 'Create an HTTP & SSL monitor (validated through SSRF guard)',
  security,
  request: jsonBody(CreateHttpMonitorBodySchema),
  responses: {
    201: {
      description: 'HTTP monitor created',
      content: {
        'application/json': {
          schema: successWrapper(z.object({ monitor: HttpMonitorSchema }), '/http-monitors', 201, 'Created')
        }
      }
    },
    400: errorResponse(400, 'Disallowed target URL (SSRF guard)', 'Bad Request'),
    401: unauthorizedResponse('Missing or invalid access token'),
    422: validationErrorResponse()
  }
})

registry.registerPath({
  method: 'patch',
  path: '/http-monitors/{id}',
  tags: ['Websites'],
  summary: 'Update an HTTP monitor',
  security,
  request: { params: idParam, ...jsonBody(UpdateHttpMonitorBodySchema) },
  responses: {
    200: {
      description: 'HTTP monitor updated',
      content: {
        'application/json': {
          schema: successWrapper(z.object({ monitor: HttpMonitorSchema }), '/http-monitors/{id}', 200, 'Updated')
        }
      }
    },
    400: errorResponse(400, 'Disallowed target URL (SSRF guard)', 'Bad Request'),
    401: unauthorizedResponse('Missing or invalid access token'),
    404: notFound,
    422: validationErrorResponse()
  }
})

registry.registerPath({
  method: 'delete',
  path: '/http-monitors/{id}',
  tags: ['Websites'],
  summary: 'Delete an HTTP monitor',
  security,
  request: { params: idParam },
  responses: {
    200: {
      description: 'HTTP monitor deleted',
      content: {
        'application/json': {
          schema: successWrapper(z.null(), '/http-monitors/{id}', 200, 'Deleted')
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token'),
    404: notFound
  }
})

registry.registerPath({
  method: 'post',
  path: '/http-monitors/{id}/check',
  tags: ['Websites'],
  summary: 'Run an immediate check on an HTTP monitor',
  security,
  request: { params: idParam },
  responses: {
    200: {
      description: 'Check completed',
      content: {
        'application/json': {
          schema: successWrapper(z.object({ monitor: HttpMonitorSchema }), '/http-monitors/{id}/check', 200, 'Checked')
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token'),
    404: notFound
  }
})
