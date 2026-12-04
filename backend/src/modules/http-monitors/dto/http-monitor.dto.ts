import { z } from 'zod/v4'

export const SSL_WARNING_DAYS = 14

const CreateHttpMonitorBodyBaseSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  url: z.url().max(2048),
  intervalSec: z.number().int().min(15).max(86_400).default(60),
  expectedStatus: z.number().int().min(100).max(599).default(200),
  timeoutMs: z.number().int().min(1000).max(30_000).default(5000),
  slowThresholdMs: z.number().int().min(100).max(30_000).default(2000),
  enabled: z.boolean().default(true)
})

export const CreateHttpMonitorBodySchema = CreateHttpMonitorBodyBaseSchema.meta({
  example: {
    name: 'Trang chủ',
    url: 'https://example.com',
    intervalSec: 60,
    expectedStatus: 200,
    timeoutMs: 5000,
    slowThresholdMs: 2000,
    enabled: true
  }
})

const UpdateHttpMonitorBodyBaseSchema = CreateHttpMonitorBodyBaseSchema.partial()

export const UpdateHttpMonitorBodySchema = UpdateHttpMonitorBodyBaseSchema.meta({
  example: { intervalSec: 120, enabled: true }
})

export type CreateHttpMonitorBody = z.infer<typeof CreateHttpMonitorBodySchema>
export type UpdateHttpMonitorBody = z.infer<typeof UpdateHttpMonitorBodySchema>
