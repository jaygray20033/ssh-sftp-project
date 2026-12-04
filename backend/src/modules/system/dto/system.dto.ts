import { z } from 'zod/v4'

// Strict systemd unit identifier: ASCII alphanumeric start, followed only by [a-zA-Z0-9._@-], no `..` or slashes.
export const SYSTEMD_UNIT_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._@-]{0,127}$/

export const isValidUnitName = (unit: string): boolean => SYSTEMD_UNIT_REGEX.test(unit) && !unit.includes('..')

const ServiceUnitQueryBaseSchema = z.object({
  unit: z
    .string()
    .trim()
    .regex(SYSTEMD_UNIT_REGEX, 'Invalid unit name: only letters, digits, ., _, @, and - are allowed')
    .refine((val) => !val.includes('..'), 'Unit name must not contain ..')
})

export const ServiceUnitQuerySchema = ServiceUnitQueryBaseSchema.meta({
  example: { unit: 'nginx.service' }
})

export type ServiceUnitQuery = z.infer<typeof ServiceUnitQuerySchema>
