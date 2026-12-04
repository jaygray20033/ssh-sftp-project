import { z } from 'zod/v4'

import {
  ALERT_DEFAULT_COOLDOWN_SEC,
  ALERT_MAX_COOLDOWN_SEC,
  ALERT_MAX_FOR_SECONDS,
  ALERT_RULE_NAME_MAX_LENGTH,
  AlertMetric,
  AlertOperator,
  AlertState
} from '@common/constants/alert.constant'

const CreateAlertRuleBodyBaseSchema = z.object({
  name: z.string().trim().min(1).max(ALERT_RULE_NAME_MAX_LENGTH).optional(),
  hostId: z.uuid().nullable().optional(),
  metric: z.enum(AlertMetric),
  operator: z.enum(AlertOperator).default(AlertOperator.GT),
  threshold: z.number().finite().min(0).max(1_000_000).default(80),
  forSeconds: z.number().int().min(0).max(ALERT_MAX_FOR_SECONDS).default(0),
  cooldownSec: z.number().int().min(0).max(ALERT_MAX_COOLDOWN_SEC).default(ALERT_DEFAULT_COOLDOWN_SEC),
  enabled: z.boolean().default(true)
})

export const CreateAlertRuleBodyExample = {
  name: 'High disk usage',
  hostId: null,
  metric: AlertMetric.DISK,
  operator: AlertOperator.GT,
  threshold: 85,
  forSeconds: 60,
  cooldownSec: 300,
  enabled: true
} satisfies z.input<typeof CreateAlertRuleBodyBaseSchema>

export const CreateAlertRuleBodySchema = CreateAlertRuleBodyBaseSchema.meta({
  example: CreateAlertRuleBodyExample
})

const UpdateAlertRuleBodyBaseSchema = z.object({
  name: z.string().trim().min(1).max(ALERT_RULE_NAME_MAX_LENGTH).optional(),
  hostId: z.uuid().nullable().optional(),
  metric: z.enum(AlertMetric).optional(),
  operator: z.enum(AlertOperator).optional(),
  threshold: z.number().finite().min(0).max(1_000_000).optional(),
  forSeconds: z.number().int().min(0).max(ALERT_MAX_FOR_SECONDS).optional(),
  cooldownSec: z.number().int().min(0).max(ALERT_MAX_COOLDOWN_SEC).optional(),
  enabled: z.boolean().optional()
})

export const UpdateAlertRuleBodyExample = {
  threshold: 90,
  enabled: true
} satisfies z.input<typeof UpdateAlertRuleBodyBaseSchema>

export const UpdateAlertRuleBodySchema = UpdateAlertRuleBodyBaseSchema.meta({
  example: UpdateAlertRuleBodyExample
})

const ListAlertRulesQueryBaseSchema = z.object({
  limit: z.coerce.number().int().positive().max(100).default(50),
  offset: z.coerce.number().int().nonnegative().default(0),
  hostId: z.uuid().optional()
})

export const ListAlertRulesQuerySchema = ListAlertRulesQueryBaseSchema.meta({
  example: { limit: 50, offset: 0 }
})

const ListAlertEventsQueryBaseSchema = z.object({
  limit: z.coerce.number().int().positive().max(100).default(20),
  offset: z.coerce.number().int().nonnegative().default(0),
  state: z.enum(AlertState).optional(),
  hostId: z.uuid().optional(),
  ruleId: z.uuid().optional()
})

export const ListAlertEventsQuerySchema = ListAlertEventsQueryBaseSchema.meta({
  example: { limit: 20, offset: 0 }
})

export type CreateAlertRuleBody = z.infer<typeof CreateAlertRuleBodySchema>
export type UpdateAlertRuleBody = z.infer<typeof UpdateAlertRuleBodySchema>
export type ListAlertRulesQuery = z.infer<typeof ListAlertRulesQuerySchema>
export type ListAlertEventsQuery = z.infer<typeof ListAlertEventsQuerySchema>
