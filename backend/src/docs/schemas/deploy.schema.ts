import { z } from 'zod/v4'

import { registry } from '@docs/registry'

import {
  DeploymentStatus,
  DeploymentStepStatus,
  DeploymentTrigger,
  ProjectPreset
} from '@common/constants/deploy.constant'

import {
  CreateProjectBodySchema,
  ListProjectsQuerySchema,
  RollbackProjectBodySchema,
  UpdateProjectBodySchema
} from '@modules/projects/dto'

import {
  conflictResponse,
  errorResponse,
  jsonBody,
  successWrapper,
  unauthorizedResponse,
  validationErrorResponse
} from './shared'

const uuidExample = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'

const DeploymentStepSchema = z.object({
  id: z.uuid().meta({ example: uuidExample }),
  name: z.string().meta({ example: 'build' }),
  status: z.enum(DeploymentStepStatus).meta({ example: DeploymentStepStatus.SUCCESS }),
  exitCode: z.number().nullable().meta({ example: 0 }),
  durationMs: z.number().nullable().meta({ example: 4200 }),
  order: z.number().meta({ example: 4 })
})

const DeploymentSchema = registry.register(
  'Deployment',
  z.object({
    id: z.uuid().meta({ example: uuidExample }),
    projectId: z.uuid().meta({ example: uuidExample }),
    status: z.enum(DeploymentStatus).meta({ example: DeploymentStatus.SUCCESS }),
    commitSha: z.string().nullable().meta({ example: '8a1c9f2' }),
    releaseName: z.string().nullable().meta({ example: '20261205010530' }),
    isRollback: z.boolean().meta({ example: false }),
    triggeredBy: z.enum(DeploymentTrigger).meta({ example: DeploymentTrigger.MANUAL }),
    startedAt: z.iso.datetime(),
    finishedAt: z.iso.datetime().nullable(),
    durationMs: z.number().nullable().meta({ example: 18500 }),
    logExcerpt: z.string().nullable().optional(),
    steps: z.array(DeploymentStepSchema).optional()
  })
)

const ProjectSchema = registry.register(
  'Project',
  z.object({
    id: z.uuid().meta({ example: uuidExample }),
    name: z.string().meta({ example: 'jobviet-web' }),
    hostId: z.uuid().meta({ example: uuidExample }),
    repoUrl: z.string().meta({ example: 'git@github.com:org/jobviet-web.git' }),
    branch: z.string().meta({ example: 'main' }),
    deployPath: z.string().meta({ example: '/var/www/jobviet-web' }),
    preset: z.enum(ProjectPreset).meta({ example: ProjectPreset.NODE_PM2 }),
    installCommand: z.string(),
    buildCommand: z.string(),
    startCommand: z.string(),
    healthCheckUrl: z.string().nullable(),
    healthCheckRetries: z.number(),
    autoRollback: z.boolean(),
    keepReleases: z.number(),
    hasEnv: z.boolean().meta({ example: true }),
    envKeys: z.array(z.string()).meta({ example: ['NODE_ENV', 'PORT'] }),
    hasWebhookSecret: z.boolean().meta({ example: true }),
    deployKeyPublic: z.string().nullable(),
    currentRelease: z.string().nullable(),
    latestDeployment: z
      .object({
        id: z.uuid(),
        status: z.enum(DeploymentStatus),
        commitSha: z.string().nullable(),
        releaseName: z.string().nullable(),
        isRollback: z.boolean(),
        triggeredBy: z.enum(DeploymentTrigger),
        startedAt: z.iso.datetime(),
        finishedAt: z.iso.datetime().nullable()
      })
      .nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime()
  })
)

const PresetSchema = z.object({
  id: z.enum(ProjectPreset),
  name: z.string(),
  description: z.string(),
  defaultBranch: z.string(),
  installCommand: z.string(),
  buildCommand: z.string(),
  startCommand: z.string(),
  steps: z.array(z.string())
})

const security = [{ bearerAuth: [] }]
const idParam = z.object({ id: z.uuid().meta({ example: uuidExample }) })
const notFound = errorResponse(404, 'Project or deployment not found', 'Not Found')

registry.registerPath({
  method: 'get',
  path: '/projects/presets',
  tags: ['Projects'],
  summary: 'List deployment presets',
  security,
  responses: {
    200: {
      description: 'Available presets',
      content: {
        'application/json': {
          schema: successWrapper(z.object({ presets: z.array(PresetSchema) }), '/projects/presets', 200, 'OK')
        }
      }
    }
  }
})

registry.registerPath({
  method: 'get',
  path: '/projects',
  tags: ['Projects'],
  summary: 'List projects (secrets and env values are never returned)',
  security,
  request: { query: ListProjectsQuerySchema },
  responses: {
    200: {
      description: 'Paginated projects',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({
              projects: z.object({
                entries: z.array(ProjectSchema),
                limit: z.number(),
                offset: z.number(),
                total_count: z.number().optional()
              })
            }),
            '/projects',
            200,
            'OK'
          )
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token')
  }
})

registry.registerPath({
  method: 'post',
  path: '/projects',
  tags: ['Projects'],
  summary: 'Create a project',
  security,
  request: jsonBody(CreateProjectBodySchema),
  responses: {
    201: {
      description: 'Project created',
      content: {
        'application/json': {
          schema: successWrapper(z.object({ project: ProjectSchema }), '/projects', 201, 'Created')
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token'),
    409: conflictResponse('A project with this name already exists'),
    422: validationErrorResponse()
  }
})

registry.registerPath({
  method: 'patch',
  path: '/projects/{id}',
  tags: ['Projects'],
  summary: 'Update a project (empty env values keep stored encrypted values)',
  security,
  request: { params: idParam, ...jsonBody(UpdateProjectBodySchema) },
  responses: {
    200: {
      description: 'Project updated',
      content: {
        'application/json': {
          schema: successWrapper(z.object({ project: ProjectSchema }), '/projects/{id}', 200, 'Updated')
        }
      }
    },
    404: notFound,
    422: validationErrorResponse()
  }
})

registry.registerPath({
  method: 'delete',
  path: '/projects/{id}',
  tags: ['Projects'],
  summary: 'Delete a project',
  security,
  request: { params: idParam },
  responses: {
    200: {
      description: 'Project deleted',
      content: {
        'application/json': {
          schema: successWrapper(z.null(), '/projects/{id}', 200, 'Deleted')
        }
      }
    },
    404: notFound
  }
})

registry.registerPath({
  method: 'post',
  path: '/projects/{id}/deploy',
  tags: ['Deployments'],
  summary: 'Trigger a manual deployment',
  security,
  request: { params: idParam },
  responses: {
    201: {
      description: 'Deployment started',
      content: {
        'application/json': {
          schema: successWrapper(z.object({ deployment: DeploymentSchema }), '/projects/{id}/deploy', 201, 'Started')
        }
      }
    },
    409: conflictResponse('A deployment is already running for this project')
  }
})

registry.registerPath({
  method: 'post',
  path: '/projects/{id}/rollback',
  tags: ['Deployments'],
  summary: 'Roll back to the previous (or specified) release',
  security,
  request: { params: idParam, ...jsonBody(RollbackProjectBodySchema) },
  responses: {
    201: {
      description: 'Rollback started',
      content: {
        'application/json': {
          schema: successWrapper(z.object({ deployment: DeploymentSchema }), '/projects/{id}/rollback', 201, 'Started')
        }
      }
    },
    409: conflictResponse('A deployment is already running for this project')
  }
})

registry.registerPath({
  method: 'post',
  path: '/projects/{id}/deploy-key',
  tags: ['Projects'],
  summary: 'Generate an ed25519 deploy key directly on the target host (returns public key only)',
  security,
  request: { params: idParam },
  responses: {
    201: {
      description: 'Public key generated on target host',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({
              publicKey: z.string().meta({ example: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI... shelldeck:app' })
            }),
            '/projects/{id}/deploy-key',
            201,
            'Generated'
          )
        }
      }
    }
  }
})

registry.registerPath({
  method: 'post',
  path: '/projects/{id}/check-repo',
  tags: ['Projects'],
  summary: 'Verify repository access from the target host via git ls-remote',
  security,
  request: { params: idParam },
  responses: {
    200: {
      description: 'Repository access result',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({
              ok: z.boolean(),
              branchFound: z.boolean().optional(),
              commitSha: z.string().nullable().optional(),
              code: z.string().optional(),
              message: z.string().optional()
            }),
            '/projects/{id}/check-repo',
            200,
            'Checked'
          )
        }
      }
    }
  }
})

registry.registerPath({
  method: 'get',
  path: '/deployments/{id}',
  tags: ['Deployments'],
  summary: 'Get deployment details, steps, and log excerpt',
  security,
  request: { params: idParam },
  responses: {
    200: {
      description: 'Deployment details',
      content: {
        'application/json': {
          schema: successWrapper(z.object({ deployment: DeploymentSchema }), '/deployments/{id}', 200, 'OK')
        }
      }
    },
    404: notFound
  }
})

registry.registerPath({
  method: 'post',
  path: '/deployments/{id}/cancel',
  tags: ['Deployments'],
  summary: 'Cancel a running deployment',
  security,
  request: { params: idParam },
  responses: {
    200: {
      description: 'Deployment cancelled',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({ deployment: DeploymentSchema }),
            '/deployments/{id}/cancel',
            200,
            'Cancelled'
          )
        }
      }
    }
  }
})

registry.registerPath({
  method: 'post',
  path: '/deployments/{id}/tickets',
  tags: ['Deployments'],
  summary: 'Issue a one-time WebSocket ticket for /api/v1/deployments/{id}/logs',
  security,
  request: { params: idParam },
  responses: {
    201: {
      description: 'Ticket issued',
      content: {
        'application/json': {
          schema: successWrapper(z.object({ ticket: z.string() }), '/deployments/{id}/tickets', 201, 'Issued')
        }
      }
    }
  }
})

registry.registerPath({
  method: 'post',
  path: '/webhooks/github/{projectId}',
  tags: ['Webhooks'],
  summary: 'GitHub push webhook (authenticated via X-Hub-Signature-256 HMAC-SHA256)',
  request: { params: z.object({ projectId: z.string() }) },
  responses: {
    200: {
      description: 'Webhook processed',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({
              accepted: z.boolean(),
              deploymentId: z.string().optional(),
              reason: z.string().optional()
            }),
            '/webhooks/github/{projectId}',
            200,
            'Processed'
          )
        }
      }
    },
    401: unauthorizedResponse('Invalid webhook signature')
  }
})
