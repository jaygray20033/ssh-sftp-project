import { z } from 'zod/v4'

export const LOG_WS_PATH = '/api/v1/logs/ws'
export const LOG_DEFAULT_TAIL_LINES = 100
export const LOG_MAX_TAIL_LINES = 500

const CreateLogTicketBodyBaseSchema = z.object({
  hostId: z.uuid(),
  source: z.enum(['file', 'journal']),
  target: z.string().trim().min(1).max(512),
  lines: z.number().int().min(10).max(LOG_MAX_TAIL_LINES).default(LOG_DEFAULT_TAIL_LINES)
})

export const CreateLogTicketBodySchema = CreateLogTicketBodyBaseSchema.meta({
  example: {
    hostId: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
    source: 'file',
    target: '/var/log/nginx/access.log',
    lines: 100
  }
})

export type CreateLogTicketBody = z.infer<typeof CreateLogTicketBodySchema>
