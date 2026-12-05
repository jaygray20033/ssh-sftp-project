import { z } from 'zod/v4'

import {
  AI_PROVIDERS,
  CI_PROVIDERS,
  DEPLOY_TARGETS,
  PACKAGE_MANAGERS,
  STACK_FRAMEWORKS,
  STACK_LANGUAGES
} from '@common/constants/generator.constant'

const SAFE_GIT_BRANCH_REGEX = /^(?!\/|.*\/\/|.*\.\.|.*@\{|[.-])[A-Za-z0-9._/-]{1,128}(?<![/.])$/
const SAFE_DOMAIN_REGEX = /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$|^localhost$/
const SAFE_DEPLOY_PATH_REGEX = /^\/[A-Za-z0-9._/-]{1,255}$/
const SAFE_VERSION_REGEX = /^v?\d+(?:\.\d+){0,2}(?:\.x)?$/
const SINGLE_LINE_CMD_REGEX = /^[^\r\n\0]{1,500}$/
const SAFE_REL_FILE_PATH_REGEX = /^(?!\/)(?!.*\.\.)[A-Za-z0-9._/-]{1,200}$/

const FORBIDDEN_SECRET_FILE_REGEX =
  /(?:^|\/)(?:\.env(?:\.(?!example$|sample$|template$)[A-Za-z0-9._-]+)?|id_rsa(?:\.pub)?|id_ed25519(?:\.pub)?|.*\.(?:pem|key|p12|pfx))$/i

export const isForbiddenSecretFilePath = (filePath: string): boolean =>
  FORBIDDEN_SECRET_FILE_REGEX.test(filePath.trim().replace(/\\/g, '/'))

export const DetectManualBodySchema = z
  .object({
    mode: z.literal('manual').default('manual'),
    files: z.array(z.string().trim().min(1).max(260)).max(500).default([]),
    contents: z
      .record(z.string().trim().min(1).max(260), z.string().max(65_536))
      .refine((obj) => Object.keys(obj).length <= 12, 'At most 12 manifest files may include content')
      .refine(
        (obj) => Object.keys(obj).every((k) => !isForbiddenSecretFilePath(k)),
        'Secret files (.env, private keys, .pem/.key) are not allowed'
      )
      .optional()
  })
  .strict()

export const DetectProjectBodySchema = z
  .object({
    mode: z.literal('project'),
    projectId: z.uuid()
  })
  .strict()

export const DetectStackBodySchema = z.union([DetectProjectBodySchema, DetectManualBodySchema])

export const EditableStackSchema = z
  .object({
    language: z.enum(STACK_LANGUAGES),
    framework: z.enum(STACK_FRAMEWORKS),
    packageManager: z.enum(PACKAGE_MANAGERS),
    nodeVersion: z.string().trim().regex(SAFE_VERSION_REGEX, 'Invalid Node version').default('22'),
    phpVersion: z.string().trim().regex(SAFE_VERSION_REGEX, 'Invalid PHP version').default('8.3'),
    pythonVersion: z.string().trim().regex(SAFE_VERSION_REGEX, 'Invalid Python version').default('3.12'),
    installCommand: z.string().trim().regex(SINGLE_LINE_CMD_REGEX).nullable().default(null),
    buildCommand: z.string().trim().regex(SINGLE_LINE_CMD_REGEX).nullable().default(null),
    testCommand: z.string().trim().regex(SINGLE_LINE_CMD_REGEX).nullable().default(null),
    lintCommand: z.string().trim().regex(SINGLE_LINE_CMD_REGEX).nullable().default(null),
    startCommand: z.string().trim().regex(SINGLE_LINE_CMD_REGEX).nullable().default(null),
    appPort: z.coerce.number().int().min(1).max(65535).default(8080),
    buildOutputDir: z
      .string()
      .trim()
      .max(120)
      .refine((v) => !v.includes('..') && !/[\r\n\0]/.test(v), 'Invalid build output directory')
      .nullable()
      .default(null),
    hasDocker: z.boolean().default(false),
    hasDockerCompose: z.boolean().default(false)
  })
  .strict()

export const GeneratorOptionsSchema = z
  .object({
    provider: z.enum(CI_PROVIDERS).default('github'),
    deployTarget: z.enum(DEPLOY_TARGETS).default('shelldeck-webhook'),
    branch: z.string().trim().regex(SAFE_GIT_BRANCH_REGEX, 'Invalid git branch name').default('main'),
    nodeVersion: z.string().trim().regex(SAFE_VERSION_REGEX, 'Invalid Node version').optional(),
    enableCache: z.boolean().default(true),
    enableTests: z.boolean().default(true),
    enableLint: z.boolean().default(true),
    includeDockerfile: z.boolean().default(true),
    includeDockerCompose: z.boolean().default(true),
    includeNginx: z.boolean().default(true),
    includePm2: z.boolean().default(true),
    domain: z.string().trim().regex(SAFE_DOMAIN_REGEX, 'Invalid domain name').default('example.com'),
    deployPath: z
      .string()
      .trim()
      .regex(SAFE_DEPLOY_PATH_REGEX, 'Invalid absolute deploy path')
      .refine((v) => !v.includes('..'), 'Deploy path must not contain ".."')
      .default('/var/www/app'),
    appName: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[A-Za-z0-9._-]+$/, 'Invalid app name')
      .optional(),
    projectId: z.uuid().optional()
  })
  .strict()

export const PreviewGeneratorBodySchema = z
  .object({
    stack: EditableStackSchema,
    options: GeneratorOptionsSchema
  })
  .strict()

export const WebhookPingBodySchema = z
  .object({
    projectId: z.uuid()
  })
  .strict()

export const GeneratedFilePayloadSchema = z
  .object({
    path: z
      .string()
      .trim()
      .regex(SAFE_REL_FILE_PATH_REGEX, 'Invalid relative file path')
      .refine((p) => !isForbiddenSecretFilePath(p), 'Secret file paths are forbidden'),
    content: z.string().min(1).max(200_000)
  })
  .strict()

export const GitHubAuthorizeQuerySchema = z.object({
  privateRepos: z.stringbool().default(false)
})

export const GitHubCallbackBodySchema = z
  .object({
    code: z.string().trim().min(1).max(512),
    state: z.string().trim().min(16).max(256)
  })
  .strict()

export const CheckGitHubConflictsBodySchema = z
  .object({
    repo: z.string().trim().min(3).max(512),
    baseBranch: z.string().trim().regex(SAFE_GIT_BRANCH_REGEX).optional(),
    files: z.array(GeneratedFilePayloadSchema).min(1).max(20)
  })
  .strict()

export const CreateGitHubPrBodySchema = z
  .object({
    repo: z.string().trim().min(3).max(512),
    baseBranch: z.string().trim().regex(SAFE_GIT_BRANCH_REGEX).optional(),
    branchName: z.string().trim().regex(SAFE_GIT_BRANCH_REGEX).default('shelldeck/ci-setup'),
    title: z.string().trim().min(3).max(200).default('ci: configure CI/CD pipeline via ShellDeck'),
    body: z.string().trim().max(4000).default('Automated CI/CD and deployment configuration generated by ShellDeck.'),
    files: z.array(GeneratedFilePayloadSchema).min(1).max(20),
    overwritePaths: z.array(z.string().trim().regex(SAFE_REL_FILE_PATH_REGEX)).max(20).default([]),
    skipPaths: z.array(z.string().trim().regex(SAFE_REL_FILE_PATH_REGEX)).max(20).default([])
  })
  .strict()

export const UpdateAiSettingsBodySchema = z
  .object({
    enabled: z.boolean(),
    provider: z.enum(AI_PROVIDERS).default('openai'),
    model: z.string().trim().min(1).max(100).optional(),
    apiKey: z.string().trim().max(512).optional()
  })
  .strict()

export const AiManifestSuggestionBodySchema = z
  .object({
    stack: EditableStackSchema,
    options: GeneratorOptionsSchema,
    files: z.array(z.string().trim().min(1).max(260)).max(300).default([]),
    contents: z
      .record(z.string().trim().min(1).max(260), z.string().max(65_536))
      .refine((obj) => Object.keys(obj).length <= 10, 'At most 10 manifest files may be included')
      .optional(),
    promptHint: z.string().trim().max(500).optional()
  })
  .strict()

export type DetectStackBody = z.infer<typeof DetectStackBodySchema>
export type EditableStackInput = z.infer<typeof EditableStackSchema>
export type GeneratorOptionsInput = z.infer<typeof GeneratorOptionsSchema>
export type PreviewGeneratorBody = z.infer<typeof PreviewGeneratorBodySchema>
export type CheckGitHubConflictsBody = z.infer<typeof CheckGitHubConflictsBodySchema>
export type CreateGitHubPrBody = z.infer<typeof CreateGitHubPrBodySchema>
export type UpdateAiSettingsBody = z.infer<typeof UpdateAiSettingsBodySchema>
export type AiManifestSuggestionBody = z.infer<typeof AiManifestSuggestionBodySchema>
