import { z } from 'zod/v4'

import { validateCronExpression } from '../cron.parser'

const SINGLE_LINE_CMD_REGEX = /^[^\r\n\0]{1,1000}$/

export const CreateCronJobBodySchema = z
  .object({
    expression: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .refine((v) => validateCronExpression(v).valid, 'Invalid cron expression'),
    command: z.string().trim().regex(SINGLE_LINE_CMD_REGEX, 'Invalid single-line command'),
    label: z
      .string()
      .trim()
      .max(120)
      .refine((v) => !/[\r\n\0]/.test(v), 'Label must be single-line')
      .nullable()
      .optional(),
    enabled: z.boolean().default(true)
  })
  .strict()

export const UpdateCronJobBodySchema = CreateCronJobBodySchema.partial()

export type CreateCronJobBody = z.infer<typeof CreateCronJobBodySchema>
export type UpdateCronJobBody = z.infer<typeof UpdateCronJobBodySchema>
