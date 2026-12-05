import { z } from 'zod/v4'

import { registry } from '@docs/registry'

import {
  AI_PROVIDERS,
  GENERATED_FILE_CATEGORIES,
  PACKAGE_MANAGERS,
  STACK_FRAMEWORKS,
  STACK_LANGUAGES
} from '@common/constants/generator.constant'

import {
  AiManifestSuggestionBodySchema,
  CheckGitHubConflictsBodySchema,
  CreateGitHubPrBodySchema,
  DetectStackBodySchema,
  GitHubAuthorizeQuerySchema,
  GitHubCallbackBodySchema,
  PreviewGeneratorBodySchema,
  UpdateAiSettingsBodySchema,
  WebhookPingBodySchema
} from '@modules/generator/dto'

import {
  badRequestResponse,
  conflictResponse,
  forbiddenResponse,
  jsonBody,
  successWrapper,
  unauthorizedResponse,
  validationErrorResponse
} from './shared'

const DetectedStackSchema = registry.register(
  'DetectedStack',
  z.object({
    language: z.enum(STACK_LANGUAGES),
    framework: z.enum(STACK_FRAMEWORKS),
    packageManager: z.enum(PACKAGE_MANAGERS),
    runtimeVersion: z.string().nullable(),
    nodeVersion: z.string(),
    phpVersion: z.string(),
    pythonVersion: z.string(),
    installCommand: z.string().nullable(),
    buildCommand: z.string().nullable(),
    testCommand: z.string().nullable(),
    lintCommand: z.string().nullable(),
    startCommand: z.string().nullable(),
    appPort: z.number(),
    buildOutputDir: z.string().nullable(),
    hasDocker: z.boolean(),
    hasDockerCompose: z.boolean(),
    hasTypeScript: z.boolean(),
    detectedFrom: z.array(z.string())
  })
)

const RenderedGeneratorFileSchema = registry.register(
  'RenderedGeneratorFile',
  z.object({
    path: z.string(),
    content: z.string(),
    category: z.enum(GENERATED_FILE_CATEGORIES),
    description: z.string()
  })
)

const GeneratorPreviewDataSchema = z.object({
  files: z.array(RenderedGeneratorFileSchema),
  requiredSecrets: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
      placeholder: z.string()
    })
  ),
  webhookGuide: z
    .object({
      webhookEndpointTemplate: z.string(),
      steps: z.array(z.string())
    })
    .nullable()
})

const GitHubStatusSchema = z.object({
  configured: z.boolean(),
  connected: z.boolean(),
  username: z.string().nullable(),
  scopes: z.string().nullable(),
  connectedAt: z.string().nullable()
})

const AiSettingsViewSchema = z.object({
  enabled: z.boolean(),
  provider: z.enum(AI_PROVIDERS),
  model: z.string(),
  hasApiKey: z.boolean()
})

registry.registerPath({
  method: 'post',
  path: '/generator/detect',
  tags: ['CI/CD Generator'],
  summary: 'Detect project stack from manifest files or remote project SFTP',
  security: [{ bearerAuth: [] }],
  request: jsonBody(DetectStackBodySchema),
  responses: {
    200: {
      description: 'Detected stack configuration',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({
              stack: DetectedStackSchema,
              source: z.enum(['manual', 'project']),
              inspectedPath: z.string().optional()
            }),
            '/api/v1/generator/detect'
          )
        }
      }
    },
    422: validationErrorResponse(),
    401: unauthorizedResponse()
  }
})

registry.registerPath({
  method: 'post',
  path: '/generator/preview',
  tags: ['CI/CD Generator'],
  summary: 'Render and validate CI/CD, Dockerfile, Compose, Nginx, and PM2 templates',
  security: [{ bearerAuth: [] }],
  request: jsonBody(PreviewGeneratorBodySchema),
  responses: {
    200: {
      description: 'Rendered CI/CD files and required secrets guide',
      content: {
        'application/json': {
          schema: successWrapper(GeneratorPreviewDataSchema, '/api/v1/generator/preview')
        }
      }
    },
    422: validationErrorResponse(),
    401: unauthorizedResponse()
  }
})

registry.registerPath({
  method: 'post',
  path: '/generator/webhook-ping',
  tags: ['CI/CD Generator'],
  summary: 'Test HMAC-SHA256 webhook signature verification for a project (ping event)',
  security: [{ bearerAuth: [] }],
  request: jsonBody(WebhookPingBodySchema),
  responses: {
    200: {
      description: 'Webhook ping verified',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({ ok: z.boolean(), outcome: z.string(), endpointPath: z.string() }),
            '/api/v1/generator/webhook-ping'
          )
        }
      }
    },
    400: badRequestResponse('Project missing webhook secret'),
    401: unauthorizedResponse()
  }
})

registry.registerPath({
  method: 'get',
  path: '/generator/github/status',
  tags: ['CI/CD Generator'],
  summary: 'Check GitHub OAuth connection status for opening PRs',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'GitHub OAuth connection status',
      content: {
        'application/json': {
          schema: successWrapper(GitHubStatusSchema, '/api/v1/generator/github/status')
        }
      }
    },
    401: unauthorizedResponse()
  }
})

registry.registerPath({
  method: 'get',
  path: '/generator/github/authorize',
  tags: ['CI/CD Generator'],
  summary: 'Get GitHub OAuth authorization URL with minimal scope',
  security: [{ bearerAuth: [] }],
  request: { query: GitHubAuthorizeQuerySchema },
  responses: {
    200: {
      description: 'GitHub authorize URL',
      content: {
        'application/json': {
          schema: successWrapper(z.object({ url: z.string() }), '/api/v1/generator/github/authorize')
        }
      }
    },
    401: unauthorizedResponse()
  }
})

registry.registerPath({
  method: 'post',
  path: '/generator/github/callback',
  tags: ['CI/CD Generator'],
  summary: 'Exchange GitHub OAuth code and store encrypted token',
  security: [{ bearerAuth: [] }],
  request: jsonBody(GitHubCallbackBodySchema),
  responses: {
    200: {
      description: 'GitHub connected',
      content: {
        'application/json': {
          schema: successWrapper(GitHubStatusSchema, '/api/v1/generator/github/callback')
        }
      }
    },
    401: unauthorizedResponse()
  }
})

registry.registerPath({
  method: 'delete',
  path: '/generator/github',
  tags: ['CI/CD Generator'],
  summary: 'Revoke GitHub OAuth token and delete stored data',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'GitHub token revoked',
      content: {
        'application/json': {
          schema: successWrapper(z.object({ revoked: z.boolean() }), '/api/v1/generator/github')
        }
      }
    },
    401: unauthorizedResponse()
  }
})

registry.registerPath({
  method: 'post',
  path: '/generator/github/check-conflicts',
  tags: ['CI/CD Generator'],
  summary: 'Inspect target repository for existing files and compute unified diffs',
  security: [{ bearerAuth: [] }],
  request: jsonBody(CheckGitHubConflictsBodySchema),
  responses: {
    200: {
      description: 'Existing file conflicts and diffs',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({
              repo: z.string(),
              baseBranch: z.string(),
              conflicts: z.array(
                z.object({
                  path: z.string(),
                  existingContent: z.string(),
                  proposedContent: z.string(),
                  diff: z.string()
                })
              )
            }),
            '/api/v1/generator/github/check-conflicts'
          )
        }
      }
    },
    401: unauthorizedResponse()
  }
})

registry.registerPath({
  method: 'post',
  path: '/generator/github/create-pr',
  tags: ['CI/CD Generator'],
  summary: 'Create shelldeck/ci-setup branch and open a Pull Request on GitHub',
  security: [{ bearerAuth: [] }],
  request: jsonBody(CreateGitHubPrBodySchema),
  responses: {
    201: {
      description: 'Pull Request created',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({
              prUrl: z.string(),
              prNumber: z.number(),
              branchName: z.string(),
              baseBranch: z.string(),
              committedFiles: z.array(z.string()),
              skippedFiles: z.array(z.string())
            }),
            '/api/v1/generator/github/create-pr',
            201
          )
        }
      }
    },
    409: conflictResponse(),
    401: unauthorizedResponse()
  }
})

registry.registerPath({
  method: 'get',
  path: '/generator/ai/settings',
  tags: ['CI/CD Generator'],
  summary: 'Get BYOK AI assistant settings (never returns API key)',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'AI settings',
      content: {
        'application/json': {
          schema: successWrapper(AiSettingsViewSchema, '/api/v1/generator/ai/settings')
        }
      }
    },
    401: unauthorizedResponse()
  }
})

registry.registerPath({
  method: 'put',
  path: '/generator/ai/settings',
  tags: ['CI/CD Generator'],
  summary: 'Update BYOK AI assistant settings and encrypted API key',
  security: [{ bearerAuth: [] }],
  request: jsonBody(UpdateAiSettingsBodySchema),
  responses: {
    200: {
      description: 'Updated AI settings',
      content: {
        'application/json': {
          schema: successWrapper(AiSettingsViewSchema, '/api/v1/generator/ai/settings')
        }
      }
    },
    401: unauthorizedResponse()
  }
})

registry.registerPath({
  method: 'delete',
  path: '/generator/ai/key',
  tags: ['CI/CD Generator'],
  summary: 'Delete stored AI API key and disable AI assistant',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'Deleted AI API key',
      content: {
        'application/json': {
          schema: successWrapper(AiSettingsViewSchema, '/api/v1/generator/ai/key')
        }
      }
    },
    401: unauthorizedResponse()
  }
})

registry.registerPath({
  method: 'post',
  path: '/generator/ai/prepare',
  tags: ['CI/CD Generator'],
  summary: 'Preview the exact redacted manifest payload that will be sent to AI',
  security: [{ bearerAuth: [] }],
  request: jsonBody(AiManifestSuggestionBodySchema),
  responses: {
    200: {
      description: 'Sanitized manifest payload',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({ payload: z.record(z.string(), z.unknown()) }),
            '/api/v1/generator/ai/prepare'
          )
        }
      }
    },
    401: unauthorizedResponse()
  }
})

registry.registerPath({
  method: 'post',
  path: '/generator/ai/suggest',
  tags: ['CI/CD Generator'],
  summary: 'Generate AI-tailored CI/CD files using user API key and validate output',
  security: [{ bearerAuth: [] }],
  request: jsonBody(AiManifestSuggestionBodySchema),
  responses: {
    200: {
      description: 'Validated AI-suggested CI/CD files',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({
              files: z.array(RenderedGeneratorFileSchema),
              notes: z.array(z.string()),
              sentPayload: z.record(z.string(), z.unknown())
            }),
            '/api/v1/generator/ai/suggest'
          )
        }
      }
    },
    403: forbiddenResponse('AI suggestions disabled'),
    401: unauthorizedResponse()
  }
})
