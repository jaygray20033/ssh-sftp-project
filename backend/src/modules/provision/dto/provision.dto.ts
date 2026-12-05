import { z } from 'zod/v4'

export const RunProvisionBodySchema = z
  .object({
    installBaseTools: z.boolean().default(true),
    installDocker: z.boolean().default(true),
    installNginx: z.boolean().default(true),
    configureFirewall: z.boolean().default(true),
    dryRun: z.boolean().default(true),
    confirmed: z.boolean().default(false)
  })
  .strict()

export type RunProvisionBody = z.infer<typeof RunProvisionBodySchema>
