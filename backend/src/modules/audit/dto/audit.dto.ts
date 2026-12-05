import { z } from 'zod/v4'

import { AUDIT_ACTIONS } from '@common/constants/audit.constant'

export const ListAuditLogsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
  action: z.enum(AUDIT_ACTIONS).optional(),
  scope: z.enum(['mine', 'all']).default('mine')
})

export type ListAuditLogsQuery = z.infer<typeof ListAuditLogsQuerySchema>
