import { z } from 'zod/v4'

import { registry } from '@docs/registry'

import { MetricsRangeQuerySchema } from '@modules/metrics/dto'

import { errorResponse, successWrapper, unauthorizedResponse, validationErrorResponse } from './shared'

const uuidExample = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'

const MetricPointSchema = registry.register(
  'MetricPoint',
  z.object({
    collectedAt: z.iso.datetime().meta({ example: '2026-11-19T10:30:00.000Z' }),
    // null when every raw sample in this bucket failed (host down).
    cpuPercent: z.number().nullable().meta({ example: 12.5 }),
    memUsedMb: z.number().nullable().meta({ example: 812 }),
    memTotalMb: z.number().nullable().meta({ example: 2048 }),
    diskUsedPercent: z.number().nullable().meta({ example: 43.2 }),
    load1: z.number().nullable().meta({ example: 0.42 }),
    load5: z.number().nullable().meta({ example: 0.38 }),
    load15: z.number().nullable().meta({ example: 0.31 }),
    uptimeSec: z.number().nullable().meta({ example: 86400 }),
    netRxBytes: z.number().nullable().meta({ example: 12345678 }),
    netTxBytes: z.number().nullable().meta({ example: 8765432 }),
    ok: z.boolean().meta({ example: true })
  })
)

const MetricsSeriesSchema = z.object({
  hostId: z.uuid().meta({ example: uuidExample }),
  range: z.enum(['1h', '6h', '24h', '7d']).meta({ example: '6h' }),
  points: z.array(MetricPointSchema).meta({ description: 'Down-sampled series, max 300 points' }),
  sampleCount: z.number().meta({ example: 360, description: 'Raw sample count before down-sampling' })
})

const LatestMetricsSchema = z.object({
  hostId: z.uuid().meta({ example: uuidExample }),
  status: z.enum(['up', 'down', 'unknown']).meta({ example: 'up' }),
  lastCheckedAt: z.iso.datetime().nullable().meta({ example: '2026-11-19T10:29:30.000Z' }),
  metrics: MetricPointSchema.nullable()
})

const OverviewHostSchema = z.object({
  id: z.uuid().meta({ example: uuidExample }),
  name: z.string().meta({ example: 'Dev server' }),
  hostname: z.string().meta({ example: '192.168.1.10' }),
  port: z.number().meta({ example: 22 }),
  status: z.enum(['up', 'down', 'unknown']).meta({ example: 'up' }),
  lastCheckedAt: z.iso.datetime().nullable().meta({ example: null }),
  metrics: MetricPointSchema.nullable()
})

const TopHostSchema = z
  .object({
    hostId: z.uuid().meta({ example: uuidExample }),
    name: z.string().meta({ example: 'Dev server' }),
    value: z.number().meta({ example: 72.4 })
  })
  .nullable()

const OverviewSchema = z.object({
  summary: z.object({
    total: z.number().meta({ example: 3 }),
    up: z.number().meta({ example: 2 }),
    down: z.number().meta({ example: 1 }),
    unknown: z.number().meta({ example: 0 }),
    topCpu: TopHostSchema,
    topDisk: TopHostSchema
  }),
  hosts: z.array(OverviewHostSchema)
})

const hostIdParam = z.object({ id: z.uuid().meta({ example: uuidExample }) })
const security = [{ bearerAuth: [] }]
const notFound = errorResponse(404, 'Host not found (or belongs to another user)', 'Not Found')

registry.registerPath({
  method: 'get',
  path: '/hosts/{id}/metrics',
  tags: ['Metrics'],
  summary: 'Host metrics time series',
  description:
    'Returns samples for the selected range, down-sampled to at most 300 points. Each point averages the successful ' +
    'samples of a time bucket; buckets with no successful sample have null values and `ok: false`.',
  security,
  request: { params: hostIdParam, query: MetricsRangeQuerySchema },
  responses: {
    200: {
      description: 'Down-sampled metrics series',
      content: {
        'application/json': {
          schema: successWrapper(MetricsSeriesSchema, '/hosts/{id}/metrics', 200, 'Host metrics retrieved successfully')
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token'),
    404: notFound,
    422: validationErrorResponse()
  }
})

registry.registerPath({
  method: 'get',
  path: '/hosts/{id}/metrics/latest',
  tags: ['Metrics'],
  summary: 'Latest metric point and host status',
  security,
  request: { params: hostIdParam },
  responses: {
    200: {
      description: 'Latest sample plus the current up/down status',
      content: {
        'application/json': {
          schema: successWrapper(
            LatestMetricsSchema,
            '/hosts/{id}/metrics/latest',
            200,
            'Latest host metrics retrieved successfully'
          )
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token'),
    404: notFound
  }
})

registry.registerPath({
  method: 'get',
  path: '/metrics/overview',
  tags: ['Metrics'],
  summary: 'Metrics summary for every host of the current user',
  description:
    'Dashboard data: host counts by status plus the hosts with the highest CPU and disk usage. No credentials or ' +
    'secrets are included.',
  security,
  responses: {
    200: {
      description: 'Overview of all hosts',
      content: {
        'application/json': {
          schema: successWrapper(OverviewSchema, '/metrics/overview', 200, 'Metrics overview retrieved successfully')
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token')
  }
})
