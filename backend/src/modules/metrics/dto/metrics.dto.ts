import { z } from 'zod/v4'

// Allowed chart ranges; the API down-samples every range to <= 300 points.
export const METRICS_RANGES = ['1h', '6h', '24h', '7d'] as const

export const MetricsRangeQueryBaseSchema = z.object({
  range: z.enum(METRICS_RANGES).default('1h')
})

export const MetricsRangeQueryExample = { range: '6h' } satisfies z.input<typeof MetricsRangeQueryBaseSchema>

export const MetricsRangeQuerySchema = MetricsRangeQueryBaseSchema.meta({ example: MetricsRangeQueryExample })

export type MetricsRange = z.infer<typeof MetricsRangeQueryBaseSchema>['range']
export type MetricsRangeQuery = z.infer<typeof MetricsRangeQuerySchema>
