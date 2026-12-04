import { z } from 'zod/v4'

import { registry } from '@docs/registry'

import { ServiceUnitQuerySchema } from '@modules/system/dto'

import { errorResponse, successWrapper, unauthorizedResponse, validationErrorResponse } from './shared'

const uuidExample = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'

const ProcessInfoSchema = z.object({
  pid: z.number().meta({ example: 1024 }),
  user: z.string().meta({ example: 'www-data' }),
  cpuPercent: z.number().nullable().meta({ example: 3.4 }),
  memPercent: z.number().nullable().meta({ example: 1.2 }),
  command: z.string().meta({ example: 'nginx' })
})

const ListeningPortSchema = z.object({
  proto: z.string().meta({ example: 'tcp' }),
  state: z.string().meta({ example: 'LISTEN' }),
  localAddress: z.string().meta({ example: '0.0.0.0:80' }),
  port: z.number().nullable().meta({ example: 80 }),
  peerAddress: z.string().meta({ example: '0.0.0.0:*' })
})

const ContainerInfoSchema = z.object({
  id: z.string().meta({ example: 'c4f9b2a19d8e' }),
  name: z.string().meta({ example: 'shelldeck-web' }),
  image: z.string().meta({ example: 'nginx:alpine' }),
  status: z.string().meta({ example: 'Up 2 hours' }),
  ports: z.string().meta({ example: '0.0.0.0:80->80/tcp' })
})

const SystemSnapshotSchema = registry.register(
  'SystemSnapshot',
  z.object({
    collectedAt: z.iso.datetime(),
    processes: z.array(ProcessInfoSchema),
    ports: z.array(ListeningPortSchema),
    docker: z.object({
      available: z.boolean().meta({ example: true }),
      containers: z.array(ContainerInfoSchema)
    })
  })
)

const ServiceStatusSchema = z.object({
  unit: z.string().meta({ example: 'nginx.service' }),
  status: z.string().meta({ example: 'active' }),
  active: z.boolean().meta({ example: true }),
  available: z.boolean().meta({ example: true })
})

const hostIdParam = z.object({ id: z.uuid().meta({ example: uuidExample }) })
const security = [{ bearerAuth: [] }]
const notFound = errorResponse(404, 'Host not found', 'Not Found')

registry.registerPath({
  method: 'get',
  path: '/hosts/{id}/system/snapshot',
  tags: ['System'],
  summary: 'Read-only snapshot of top processes, listening ports, and Docker containers',
  security,
  request: { params: hostIdParam },
  responses: {
    200: {
      description: 'System snapshot',
      content: {
        'application/json': {
          schema: successWrapper(SystemSnapshotSchema, '/hosts/{id}/system/snapshot', 200, 'OK')
        }
      }
    },
    400: errorResponse(400, 'HOST_KEY_UNVERIFIED', 'Bad Request'),
    401: unauthorizedResponse('Missing or invalid access token'),
    404: notFound
  }
})

registry.registerPath({
  method: 'get',
  path: '/hosts/{id}/system/service-status',
  tags: ['System'],
  summary: 'Check systemd unit status (strict unit regex whitelist)',
  security,
  request: { params: hostIdParam, query: ServiceUnitQuerySchema },
  responses: {
    200: {
      description: 'Service unit state',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({ service: ServiceStatusSchema }),
            '/hosts/{id}/system/service-status',
            200,
            'OK'
          )
        }
      }
    },
    400: errorResponse(400, 'HOST_KEY_UNVERIFIED or invalid unit', 'Bad Request'),
    401: unauthorizedResponse('Missing or invalid access token'),
    404: notFound,
    422: validationErrorResponse()
  }
})
