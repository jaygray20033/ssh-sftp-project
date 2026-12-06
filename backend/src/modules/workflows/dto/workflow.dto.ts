import { z } from 'zod/v4'

import { WORKFLOW_SOURCE_TYPES } from '@common/constants/workflow.constant'

const SAFE_DEPLOY_PATH_REGEX = /^\/[A-Za-z0-9._/-]{2,255}$/
const FORBIDDEN_SYSTEM_PREFIXES = [
  '/etc',
  '/bin',
  '/sbin',
  '/usr/bin',
  '/usr/sbin',
  '/boot',
  '/proc',
  '/sys',
  '/dev',
  '/root'
]
const SAFE_GIT_BRANCH_REGEX = /^(?!\/|.*\/\/|.*\.\.|.*@\{|[.-])[A-Za-z0-9._/-]{1,128}(?<![/.])$/
const SAFE_DOMAIN_REGEX = /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/
const ENV_KEY_REGEX = /^[A-Z_][A-Z0-9_]{0,127}$/

const isSafeGitUrl = (url: string): boolean => {
  if (/^git@[A-Za-z0-9._-]+:[A-Za-z0-9._/-]+(?:\.git)?$/.test(url)) return true
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password && Boolean(parsed.hostname)
  } catch {
    return false
  }
}

const isSafeDeployPath = (p: string): boolean => {
  if (!SAFE_DEPLOY_PATH_REGEX.test(p) || p.includes('..') || p === '/') return false
  const clean = p.replace(/\/+$/, '')
  return !FORBIDDEN_SYSTEM_PREFIXES.some((prefix) => clean === prefix || clean.startsWith(`${prefix}/`))
}

export const CreateWorkflowBodySchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    hostId: z.uuid(),
    sourceType: z.enum(WORKFLOW_SOURCE_TYPES).default('git'),
    repoUrl: z
      .string()
      .trim()
      .max(512)
      .refine((v) => !v || isSafeGitUrl(v), 'Repository URL must use https:// (without credentials) or git@')
      .nullable()
      .optional(),
    branch: z.string().trim().regex(SAFE_GIT_BRANCH_REGEX, 'Invalid git branch').default('main'),
    deployPath: z.string().trim().refine(isSafeDeployPath, 'Invalid or restricted absolute deployPath'),
    frontendDeployPath: z
      .string()
      .trim()
      .refine((v) => !v || isSafeDeployPath(v), 'Invalid or restricted absolute frontendDeployPath')
      .nullable()
      .optional(),
    domain: z
      .string()
      .trim()
      .max(255)
      .refine((v) => !v || SAFE_DOMAIN_REGEX.test(v), 'Invalid domain name')
      .nullable()
      .optional(),
    appPort: z.coerce.number().int().min(1).max(65535).nullable().optional(),
    env: z.record(z.string().regex(ENV_KEY_REGEX, 'Invalid env variable name'), z.string().max(8192)).optional(),
    enableProvision: z.boolean().default(false),
    enableStackDetection: z.boolean().default(true),
    enableCicdGenerator: z.boolean().default(true),
    openGithubPr: z.boolean().default(false),
    enableDeploy: z.boolean().default(true),
    enableNginxProxy: z.boolean().default(false),
    enableSslCertbot: z.boolean().default(false),
    certbotEmail: z.email().nullable().optional(),
    enableMonitoring: z.boolean().default(true),
    notifyOnFinish: z.boolean().default(true),
    autoRunNow: z.boolean().default(true)
  })
  .strict()
  .refine((val) => val.sourceType !== 'git' || Boolean(val.repoUrl?.trim()), {
    message: 'repoUrl is required when sourceType is "git"',
    path: ['repoUrl']
  })
  .refine(
    (val) => {
      if (!val.frontendDeployPath?.trim()) return true
      return val.frontendDeployPath.trim().replace(/\/+$/, '') !== val.deployPath.trim().replace(/\/+$/, '')
    },
    {
      message: 'frontendDeployPath must differ from deployPath (or leave empty to keep in one directory)',
      path: ['frontendDeployPath']
    }
  )

export const UpdateWorkflowBodySchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    repoUrl: z
      .string()
      .trim()
      .max(512)
      .refine((v) => !v || isSafeGitUrl(v), 'Invalid git repository URL')
      .nullable()
      .optional(),
    branch: z.string().trim().regex(SAFE_GIT_BRANCH_REGEX).optional(),
    frontendDeployPath: z
      .string()
      .trim()
      .refine((v) => !v || isSafeDeployPath(v), 'Invalid or restricted absolute frontendDeployPath')
      .nullable()
      .optional(),
    domain: z
      .string()
      .trim()
      .max(255)
      .refine((v) => !v || SAFE_DOMAIN_REGEX.test(v), 'Invalid domain name')
      .nullable()
      .optional(),
    appPort: z.coerce.number().int().min(1).max(65535).nullable().optional(),
    env: z.record(z.string().regex(ENV_KEY_REGEX), z.string().max(8192).nullable()).optional(),
    enableProvision: z.boolean().optional(),
    enableStackDetection: z.boolean().optional(),
    enableCicdGenerator: z.boolean().optional(),
    openGithubPr: z.boolean().optional(),
    enableDeploy: z.boolean().optional(),
    enableNginxProxy: z.boolean().optional(),
    enableSslCertbot: z.boolean().optional(),
    certbotEmail: z.email().nullable().optional(),
    enableMonitoring: z.boolean().optional(),
    notifyOnFinish: z.boolean().optional()
  })
  .strict()

export type CreateWorkflowBody = z.infer<typeof CreateWorkflowBodySchema>
export type UpdateWorkflowBody = z.infer<typeof UpdateWorkflowBodySchema>
