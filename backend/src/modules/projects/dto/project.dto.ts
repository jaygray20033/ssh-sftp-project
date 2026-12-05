import { z } from 'zod/v4'

import { PROJECT_COMMAND_MAX_LENGTH, PROJECT_NAME_MAX_LENGTH, ProjectPreset } from '@common/constants/deploy.constant'
import { parseSafeHttpUrl } from '@common/utils/safe-http'

const FORBIDDEN_DEPLOY_ROOTS = new Set([
  '/',
  '/bin',
  '/boot',
  '/dev',
  '/etc',
  '/lib',
  '/lib64',
  '/proc',
  '/root',
  '/run',
  '/sbin',
  '/sys',
  '/usr'
])

export const ENV_KEY_REGEX = /^[A-Z_][A-Z0-9_]{0,127}$/
export const DEPLOY_PATH_REGEX = /^\/[a-zA-Z0-9._/-]{2,255}$/
export const GIT_HTTPS_URL_REGEX = /^https:\/\/[a-zA-Z0-9._-]+(:[0-9]{1,5})?\/[a-zA-Z0-9._/~-]+$/
export const GIT_SSH_URL_REGEX = /^git@[a-zA-Z0-9._-]+:[a-zA-Z0-9._/-]+$/
export const GIT_BRANCH_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,127}$/

export const isValidDeployPath = (raw: string): boolean => {
  if (!DEPLOY_PATH_REGEX.test(raw)) return false
  const cleaned = raw.replace(/\/+$/, '')
  if (!cleaned || FORBIDDEN_DEPLOY_ROOTS.has(cleaned)) return false
  const parts = cleaned.split('/')
  if (parts.includes('..') || parts.includes('.')) return false
  for (const forbidden of ['/etc/', '/proc/', '/sys/', '/dev/', '/boot/']) {
    if (cleaned.startsWith(forbidden)) return false
  }
  return true
}

export const isValidRepoUrl = (raw: string): boolean => {
  if (/[\0\r\n\s'"`;$&|<>]/.test(raw)) return false
  if (raw.includes('..')) return false
  if (GIT_HTTPS_URL_REGEX.test(raw)) {
    try {
      const parsed = new URL(raw)
      return parsed.protocol === 'https:' && !parsed.username && !parsed.password && !parsed.search && !parsed.hash
    } catch {
      return false
    }
  }
  if (GIT_SSH_URL_REGEX.test(raw)) {
    const colonIdx = raw.indexOf(':')
    const repoPart = raw.slice(colonIdx + 1)
    return Boolean(repoPart) && !repoPart.startsWith('-')
  }
  return false
}

export const isValidGitBranch = (raw: string): boolean => {
  if (!GIT_BRANCH_REGEX.test(raw)) return false
  if (raw.includes('..') || raw.includes('//') || raw.includes('@{')) return false
  if (raw.endsWith('/') || raw.endsWith('.lock') || raw.endsWith('.')) return false
  return true
}

const deployPathSchema = z
  .string()
  .trim()
  .refine(isValidDeployPath, 'deployPath must be a safe absolute path without .. or system directories')
  .transform((val) => val.replace(/\/+$/, ''))

const repoUrlSchema = z
  .string()
  .trim()
  .max(512)
  .refine(isValidRepoUrl, 'repoUrl must be a valid https:// or git@ repository URL without credentials')

const branchSchema = z.string().trim().refine(isValidGitBranch, 'Invalid git branch name')

const singleLineCommandSchema = z
  .string()
  .max(PROJECT_COMMAND_MAX_LENGTH)
  .refine((val) => !/[\r\n\0]/.test(val), 'Command must not contain line breaks or NUL bytes')

const healthCheckUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .refine((val) => {
    try {
      parseSafeHttpUrl(val)
      return true
    } catch {
      return false
    }
  }, 'healthCheckUrl must be a valid http:// or https:// URL without embedded credentials')
  .nullable()

const createEnvSchema = z.record(
  z.string().regex(ENV_KEY_REGEX, 'Environment variable name must match ^[A-Z_][A-Z0-9_]*$'),
  z
    .string()
    .max(8192)
    .refine((v) => !v.includes('\0'), 'Environment variable value cannot contain NUL bytes')
)

const updateEnvSchema = z.record(
  z.string().regex(ENV_KEY_REGEX, 'Environment variable name must match ^[A-Z_][A-Z0-9_]*$'),
  z
    .string()
    .max(8192)
    .refine((v) => !v.includes('\0'), 'Environment variable value cannot contain NUL bytes')
    .nullable()
)

const CreateProjectBodyBaseSchema = z.object({
  name: z.string().trim().min(1).max(PROJECT_NAME_MAX_LENGTH),
  hostId: z.uuid(),
  repoUrl: repoUrlSchema,
  branch: branchSchema.default('main'),
  deployPath: deployPathSchema,
  preset: z.enum(ProjectPreset),
  installCommand: singleLineCommandSchema.optional(),
  buildCommand: singleLineCommandSchema.optional(),
  startCommand: singleLineCommandSchema.optional(),
  healthCheckUrl: healthCheckUrlSchema.optional(),
  healthCheckRetries: z.number().int().min(1).max(15).default(5),
  autoRollback: z.boolean().default(true),
  keepReleases: z.number().int().min(1).max(50).default(5),
  webhookSecret: z.string().min(8).max(256).optional(),
  env: createEnvSchema.optional()
})

export const CreateProjectBodySchema = CreateProjectBodyBaseSchema.meta({
  example: {
    name: 'jobviet-web',
    hostId: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
    repoUrl: 'git@github.com:org/jobviet-web.git',
    branch: 'main',
    deployPath: '/var/www/jobviet-web',
    preset: ProjectPreset.NODE_PM2,
    keepReleases: 5,
    autoRollback: true,
    env: { NODE_ENV: 'production', PORT: '3000' }
  }
})

const UpdateProjectBodyBaseSchema = z.object({
  name: z.string().trim().min(1).max(PROJECT_NAME_MAX_LENGTH).optional(),
  hostId: z.uuid().optional(),
  repoUrl: repoUrlSchema.optional(),
  branch: branchSchema.optional(),
  deployPath: deployPathSchema.optional(),
  preset: z.enum(ProjectPreset).optional(),
  installCommand: singleLineCommandSchema.optional(),
  buildCommand: singleLineCommandSchema.optional(),
  startCommand: singleLineCommandSchema.optional(),
  healthCheckUrl: healthCheckUrlSchema.optional(),
  healthCheckRetries: z.number().int().min(1).max(15).optional(),
  autoRollback: z.boolean().optional(),
  keepReleases: z.number().int().min(1).max(50).optional(),
  webhookSecret: z.string().max(256).nullable().optional(),
  env: updateEnvSchema.optional()
})

export const UpdateProjectBodySchema = UpdateProjectBodyBaseSchema.meta({
  example: { branch: 'production', keepReleases: 5 }
})

const ListProjectsQueryBaseSchema = z.object({
  limit: z.coerce.number().int().positive().max(100).default(20),
  offset: z.coerce.number().int().nonnegative().default(0),
  search: z.string().trim().max(100).optional(),
  hostId: z.uuid().optional()
})

export const ListProjectsQuerySchema = ListProjectsQueryBaseSchema.meta({
  example: { limit: 20, offset: 0 }
})

const RollbackProjectBodyBaseSchema = z.object({
  targetRelease: z
    .string()
    .trim()
    .regex(/^[0-9]{14}$/, 'Release identifier must be a 14-digit timestamp')
    .optional()
})

export const RollbackProjectBodySchema = RollbackProjectBodyBaseSchema.meta({
  example: {}
})

export type CreateProjectBody = z.infer<typeof CreateProjectBodySchema>
export type UpdateProjectBody = z.infer<typeof UpdateProjectBodySchema>
export type ListProjectsQuery = z.infer<typeof ListProjectsQuerySchema>
export type RollbackProjectBody = z.infer<typeof RollbackProjectBodySchema>
