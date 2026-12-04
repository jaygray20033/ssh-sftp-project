import { z } from 'zod/v4'

import { registry } from '@docs/registry'

import { NotificationChannelType } from '@common/constants/notification.constant'

import { CreateNotificationChannelBodySchema, UpdateNotificationChannelBodySchema } from '@modules/notifications/dto'

import { errorResponse, jsonBody, successWrapper, unauthorizedResponse, validationErrorResponse } from './shared'

const uuidExample = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'

const NotificationChannelSchema = registry.register(
  'NotificationChannel',
  z.object({
    id: z.uuid().meta({ example: uuidExample }),
    name: z.string().meta({ example: 'Ops Webhook' }),
    type: z.enum(NotificationChannelType).meta({ example: NotificationChannelType.WEBHOOK }),
    enabled: z.boolean().meta({ example: true }),
    hasBotToken: z.boolean().meta({ example: false }),
    hasSecret: z.boolean().meta({ example: true }),
    chatId: z.string().nullable().meta({ example: null }),
    webhookUrl: z.string().nullable().meta({ example: 'https://hooks.example.com/shelldeck' }),
    emailTo: z.string().nullable().meta({ example: null }),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime()
  })
)

const security = [{ bearerAuth: [] }]
const idParam = z.object({ id: z.uuid().meta({ example: uuidExample }) })
const notFound = errorResponse(404, 'Notification channel not found', 'Not Found')

registry.registerPath({
  method: 'get',
  path: '/notification-channels',
  tags: ['Notifications'],
  summary: 'List notification channels (tokens and secrets are never returned)',
  security,
  responses: {
    200: {
      description: 'Notification channels of the current user',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({ channels: z.array(NotificationChannelSchema) }),
            '/notification-channels',
            200,
            'OK'
          )
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token')
  }
})

registry.registerPath({
  method: 'post',
  path: '/notification-channels',
  tags: ['Notifications'],
  summary: 'Create a notification channel',
  security,
  request: jsonBody(CreateNotificationChannelBodySchema),
  responses: {
    201: {
      description: 'Channel created',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({ channel: NotificationChannelSchema }),
            '/notification-channels',
            201,
            'Notification channel created successfully'
          )
        }
      }
    },
    400: errorResponse(400, 'Disallowed webhook URL (SSRF guard)', 'Bad Request'),
    401: unauthorizedResponse('Missing or invalid access token'),
    422: validationErrorResponse()
  }
})

registry.registerPath({
  method: 'patch',
  path: '/notification-channels/{id}',
  tags: ['Notifications'],
  summary: 'Update a notification channel (omit secret/botToken to keep stored value)',
  security,
  request: { params: idParam, ...jsonBody(UpdateNotificationChannelBodySchema) },
  responses: {
    200: {
      description: 'Channel updated',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({ channel: NotificationChannelSchema }),
            '/notification-channels/{id}',
            200,
            'Notification channel updated successfully'
          )
        }
      }
    },
    400: errorResponse(400, 'Disallowed webhook URL (SSRF guard)', 'Bad Request'),
    401: unauthorizedResponse('Missing or invalid access token'),
    404: notFound,
    422: validationErrorResponse()
  }
})

registry.registerPath({
  method: 'delete',
  path: '/notification-channels/{id}',
  tags: ['Notifications'],
  summary: 'Delete a notification channel',
  security,
  request: { params: idParam },
  responses: {
    200: {
      description: 'Channel deleted',
      content: {
        'application/json': {
          schema: successWrapper(z.null(), '/notification-channels/{id}', 200, 'Notification channel deleted')
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token'),
    404: notFound
  }
})

registry.registerPath({
  method: 'post',
  path: '/notification-channels/{id}/test',
  tags: ['Notifications'],
  summary: 'Send a test message through this notification channel',
  security,
  request: { params: idParam },
  responses: {
    200: {
      description: 'Test notification sent',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({ ok: z.literal(true) }),
            '/notification-channels/{id}/test',
            200,
            'Test notification sent successfully'
          )
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token'),
    404: notFound,
    502: errorResponse(502, 'Delivery failed', 'Bad Gateway')
  }
})
