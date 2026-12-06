import { z } from 'zod/v4'

import { registry } from '@docs/registry'

import { CreateWorkflowBodySchema, UpdateWorkflowBodySchema } from '@modules/workflows/dto/workflow.dto'

import { conflictResponse, forbiddenResponse, jsonBody, successWrapper, unauthorizedResponse } from './shared'

registry.registerPath({
  method: 'get',
  path: '/workflows/host-layout/{hostId}',
  tags: ['Workflow Automation'],
  summary: 'Inspect VPS directory conventions for Backend and Frontend projects (read-only)',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ hostId: z.uuid() }) },
  responses: {
    200: {
      description: 'Detected host FE/BE directory layout',
      content: {
        'application/json': {
          schema: successWrapper(z.record(z.string(), z.unknown()), '/api/v1/workflows/host-layout/uuid')
        }
      }
    },
    401: unauthorizedResponse()
  }
})

registry.registerPath({
  method: 'get',
  path: '/workflows',
  tags: ['Workflow Automation'],
  summary: 'List saved end-to-end automation workflows',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'Workflow list',
      content: {
        'application/json': {
          schema: successWrapper(z.record(z.string(), z.unknown()), '/api/v1/workflows')
        }
      }
    },
    401: unauthorizedResponse()
  }
})

registry.registerPath({
  method: 'post',
  path: '/workflows',
  tags: ['Workflow Automation'],
  summary: 'Create a reusable end-to-end CI/CD + Deploy + Monitoring workflow',
  security: [{ bearerAuth: [] }],
  request: jsonBody(CreateWorkflowBodySchema),
  responses: {
    201: {
      description: 'Workflow created',
      content: {
        'application/json': {
          schema: successWrapper(z.record(z.string(), z.unknown()), '/api/v1/workflows', 201)
        }
      }
    },
    401: unauthorizedResponse(),
    403: forbiddenResponse(),
    409: conflictResponse()
  }
})

registry.registerPath({
  method: 'get',
  path: '/workflows/{id}',
  tags: ['Workflow Automation'],
  summary: 'Get workflow detail and execution history',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.uuid() }) },
  responses: {
    200: {
      description: 'Workflow detail and runs',
      content: {
        'application/json': {
          schema: successWrapper(z.record(z.string(), z.unknown()), '/api/v1/workflows/{id}')
        }
      }
    },
    401: unauthorizedResponse()
  }
})

registry.registerPath({
  method: 'patch',
  path: '/workflows/{id}',
  tags: ['Workflow Automation'],
  summary: 'Update workflow configuration and encrypted environment variables',
  security: [{ bearerAuth: [] }],
  request: {
    params: z.object({ id: z.uuid() }),
    ...jsonBody(UpdateWorkflowBodySchema)
  },
  responses: {
    200: {
      description: 'Updated workflow',
      content: {
        'application/json': {
          schema: successWrapper(z.record(z.string(), z.unknown()), '/api/v1/workflows/{id}')
        }
      }
    },
    401: unauthorizedResponse(),
    403: forbiddenResponse()
  }
})

registry.registerPath({
  method: 'post',
  path: '/workflows/{id}/run',
  tags: ['Workflow Automation'],
  summary: 'Trigger a new end-to-end execution of the workflow',
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ id: z.uuid() }) },
  responses: {
    201: {
      description: 'Workflow run started',
      content: {
        'application/json': {
          schema: successWrapper(z.record(z.string(), z.unknown()), '/api/v1/workflows/{id}/run', 201)
        }
      }
    },
    401: unauthorizedResponse(),
    403: forbiddenResponse(),
    409: conflictResponse()
  }
})
