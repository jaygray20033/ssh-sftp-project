import { z } from 'zod/v4'

export const TrustHostKeyBodySchema = z.object({
  fingerprint: z
    .string()
    .trim()
    .regex(/^SHA256:[A-Za-z0-9+/]{43}$/, 'Invalid SHA256 host key fingerprint format')
})

export type TrustHostKeyBody = z.infer<typeof TrustHostKeyBodySchema>
