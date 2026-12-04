import { z } from 'zod/v4'

import { registry } from '@docs/registry'

import { AlertMetric, AlertOperator, AlertState } from '@common/constants/alert.constant'

import {
  CreateAlertRuleBodySchema,
  ListAlertEventsQuerySchema,
  ListAlertRulesQuerySchema,
  UpdateAlertRuleBodySchema
} from '@modules/alerts/dto'

import { errorResponse, jsonBody, successWrapper, unauthorizedResponse, validationErrorResponse } from './shared'

const uuidExample = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'

const AlertRuleSchema = registry.register(
  'AlertRule',
  z.object({
    id: z.uuid().meta({ example: uuidExample }),
    name: z.string().meta({ example: 'High disk usage' }),
    hostId: z.uuid().nullable().meta({ example: null }),
    metric: z.enum(AlertMetric).meta({ example: AlertMetric.DISK }),
    operator: z.enum(AlertOperator).meta({ example: AlertOperator.GT }),
    threshold: z.number().meta({ example: 85 }),
    forSeconds: z.number().meta({ example: 60 }),
    cooldownSec: z.number().meta({ example: 300 }),
    enabled: z.boolean().meta({ example: true }),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime()
  })
)

const AlertEventSchema = registry.register(
  'AlertEvent',
  z.object({
    id: z.uuid().meta({ example: uuidExample }),
    ruleId: z.uuid().nullable().meta({ example: uuidExample }),
    hostId: z.uuid().nullable().meta({ example: uuidExample }),
    hostLabel: z.string().meta({ example: 'prod-web-1' }),
    metric: z.string().meta({ example: 'disk' }),
    state: z.enum(AlertState).meta({ example: AlertState.FIRING }),
    value: z.number().meta({ example: 91.4 }),
    threshold: z.number().meta({ example: 85 }),
    startedAt: z.iso.datetime(),
    resolvedAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime()
  })
)

const PaginatedAlertRulesSchema = z.object({
  entries: z.array(AlertRuleSchema),
  limit: z.number().meta({ example: 50 }),
  offset: z.number().meta({ example: 0 }),
  total_count: z.number().optional().meta({ example: 1 })
})

const PaginatedAlertEventsSchema = z.object({
  entries: z.array(AlertEventSchema),
  limit: z.number().meta({ example: 20 }),
  offset: z.number().meta({ example: 0 }),
  total_count: z.number().optional().meta({ example: 1 })
})

const security = [{ bearerAuth: [] }]
const idParam = z.object({ id: z.uuid().meta({ example: uuidExample }) })
const notFound = errorResponse(404, 'Alert rule not found (or belongs to another user)', 'Not Found')

registry.registerPath({
  method: 'get',
  path: '/alert-rules',
  tags: ['Alerts'],
  summary: 'List alert rules',
  security,
  request: { query: ListAlertRulesQuerySchema },
  responses: {
    200: {
      description: 'Paginated alert rules of the current user',
      content: {
        'application/json': {
          schema: successWrapper(z.object({ rules: PaginatedAlertRulesSchema }), '/alert-rules', 200, 'OK')
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token'),
    422: validationErrorResponse()
  }
})

registry.registerPath({
  method: 'get',
  path: '/alert-rules/{id}',
  tags: ['Alerts'],
  summary: 'Get an alert rule',
  security,
  request: { params: idParam },
  responses: {
    200: {
      description: 'Alert rule details',
      content: {
        'application/json': {
          schema: successWrapper(z.object({ rule: AlertRuleSchema }), '/alert-rules/{id}', 200, 'OK')
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token'),
    404: notFound
  }
})

registry.registerPath({
  method: 'post',
  path: '/alert-rules',
  tags: ['Alerts'],
  summary: 'Create an alert rule',
  security,
  request: jsonBody(CreateAlertRuleBodySchema),
  responses: {
    201: {
      description: 'Alert rule created',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({ rule: AlertRuleSchema }),
            '/alert-rules',
            201,
            'Alert rule created successfully'
          )
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token'),
    404: errorResponse(404, 'Host not found', 'Not Found'),
    422: validationErrorResponse()
  }
})

registry.registerPath({
  method: 'patch',
  path: '/alert-rules/{id}',
  tags: ['Alerts'],
  summary: 'Update an alert rule',
  security,
  request: { params: idParam, ...jsonBody(UpdateAlertRuleBodySchema) },
  responses: {
    200: {
      description: 'Alert rule updated',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({ rule: AlertRuleSchema }),
            '/alert-rules/{id}',
            200,
            'Alert rule updated successfully'
          )
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token'),
    404: notFound,
    422: validationErrorResponse()
  }
})

registry.registerPath({
  method: 'delete',
  path: '/alert-rules/{id}',
  tags: ['Alerts'],
  summary: 'Delete an alert rule',
  security,
  request: { params: idParam },
  responses: {
    200: {
      description: 'Alert rule deleted',
      content: {
        'application/json': {
          schema: successWrapper(z.null(), '/alert-rules/{id}', 200, 'Alert rule deleted successfully')
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token'),
    404: notFound
  }
})

registry.registerPath({
  method: 'get',
  path: '/alert-events',
  tags: ['Alerts'],
  summary: 'List alert events (paginated, newest first)',
  security,
  request: { query: ListAlertEventsQuerySchema },
  responses: {
    200: {
      description: 'Paginated alert events of the current user',
      content: {
        'application/json': {
          schema: successWrapper(z.object({ events: PaginatedAlertEventsSchema }), '/alert-events', 200, 'OK')
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token'),
    422: validationErrorResponse()
  }
})
