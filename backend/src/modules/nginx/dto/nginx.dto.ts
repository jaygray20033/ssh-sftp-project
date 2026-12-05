import { z } from 'zod/v4'

export const NGINX_LOCATIONS = ['conf.d', 'sites-available'] as const
export type NginxLocation = (typeof NGINX_LOCATIONS)[number]

const SAFE_CONFIG_NAME_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/
const SAFE_DOMAIN_REGEX = /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/
const SAFE_WEBROOT_REGEX = /^\/[a-zA-Z0-9._/-]{1,120}$/

export const NginxConfigParamsSchema = z.object({
  location: z.enum(NGINX_LOCATIONS),
  name: z
    .string()
    .trim()
    .regex(SAFE_CONFIG_NAME_REGEX, 'Invalid Nginx config file name')
    .refine((n) => !n.includes('..'), 'Path traversal is forbidden')
})

export const SaveNginxConfigBodySchema = z
  .object({
    content: z.string().min(1).max(131_072),
    enableSite: z.boolean().default(true)
  })
  .strict()

export const IssueCertbotBodySchema = z
  .object({
    domains: z.array(z.string().trim().regex(SAFE_DOMAIN_REGEX, 'Invalid domain name')).min(1).max(5),
    email: z.email(),
    mode: z.enum(['nginx', 'webroot']).default('nginx'),
    webrootPath: z
      .string()
      .trim()
      .regex(SAFE_WEBROOT_REGEX, 'Invalid webroot path')
      .refine((p) => !p.includes('..'), 'Path traversal is forbidden')
      .default('/var/www/certbot'),
    dryRun: z.boolean().default(false)
  })
  .strict()

export const RenewCertbotBodySchema = z
  .object({
    dryRun: z.boolean().default(false)
  })
  .strict()

export type NginxConfigParams = z.infer<typeof NginxConfigParamsSchema>
export type SaveNginxConfigBody = z.infer<typeof SaveNginxConfigBodySchema>
export type IssueCertbotBody = z.infer<typeof IssueCertbotBodySchema>
export type RenewCertbotBody = z.infer<typeof RenewCertbotBodySchema>
