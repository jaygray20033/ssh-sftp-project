export const STACK_LANGUAGES = ['typescript', 'javascript', 'php', 'python', 'static', 'unknown'] as const
export type StackLanguage = (typeof STACK_LANGUAGES)[number]

export const STACK_FRAMEWORKS = [
  'express',
  'nestjs',
  'nextjs',
  'vite-react',
  'node',
  'laravel',
  'php',
  'fastapi',
  'django',
  'flask',
  'python',
  'static',
  'unknown'
] as const
export type StackFramework = (typeof STACK_FRAMEWORKS)[number]

export const PACKAGE_MANAGERS = ['pnpm', 'yarn', 'npm', 'composer', 'pip', 'none'] as const
export type PackageManager = (typeof PACKAGE_MANAGERS)[number]

export const CI_PROVIDERS = ['github', 'gitlab'] as const
export type CiProvider = (typeof CI_PROVIDERS)[number]

export const DEPLOY_TARGETS = ['ssh', 'shelldeck-webhook'] as const
export type DeployTarget = (typeof DEPLOY_TARGETS)[number]

export const AI_PROVIDERS = ['openai', 'gemini'] as const
export type AiProvider = (typeof AI_PROVIDERS)[number]

export const GENERATED_FILE_CATEGORIES = ['ci', 'cd', 'docker', 'infra', 'process'] as const
export type GeneratedFileCategory = (typeof GENERATED_FILE_CATEGORIES)[number]
