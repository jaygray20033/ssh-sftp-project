import { z } from 'zod/v4'

import { registry } from '@docs/registry'

import {
  DeleteSftpQuerySchema,
  DownloadSftpQuerySchema,
  ListSftpQuerySchema,
  MkdirSftpBodySchema,
  RenameSftpBodySchema,
  UploadSftpQuerySchema
} from '@modules/sftp/dto'

import {
  conflictResponse,
  errorResponse,
  jsonBody,
  successWrapper,
  unauthorizedResponse,
  validationErrorResponse
} from './shared'

const uuidExample = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'
const hostIdParam = z.object({ id: z.uuid().meta({ example: uuidExample }) })
const security = [{ bearerAuth: [] }]
const notFound = errorResponse(404, 'Host or remote path not found', 'Not Found')
const forbidden = errorResponse(403, 'Permission denied on remote host', 'Forbidden')
const badGateway = errorResponse(502, 'Remote SFTP operation failed', 'Bad Gateway')

const SftpEntrySchema = registry.register(
  'SftpEntry',
  z.object({
    name: z.string().meta({ example: 'nginx.conf' }),
    path: z.string().meta({ example: '/etc/nginx/nginx.conf' }),
    type: z.enum(['directory', 'file', 'symlink', 'other']).meta({ example: 'file' }),
    size: z.number().meta({ example: 2048 }),
    mtime: z.number().meta({ example: 1730000000000 }),
    mode: z.number().meta({ example: 33188 }),
    permissions: z.string().meta({ example: '-rw-r--r--' })
  })
)

const SftpListResponseSchema = registry.register(
  'SftpListResponse',
  z.object({
    cwd: z.string().meta({ example: '/home/dev' }),
    homeDir: z.string().meta({ example: '/home/dev' }),
    entries: z.array(SftpEntrySchema)
  })
)

registry.registerPath({
  method: 'get',
  path: '/hosts/{id}/sftp/list',
  tags: ['SFTP'],
  summary: 'List remote directory entries (directories first, sorted by name)',
  security,
  request: { params: hostIdParam, query: ListSftpQuerySchema },
  responses: {
    200: {
      description: 'Directory listing',
      content: {
        'application/json': {
          schema: successWrapper(
            SftpListResponseSchema,
            '/hosts/{id}/sftp/list',
            200,
            'Directory listing retrieved successfully'
          )
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token'),
    403: forbidden,
    404: notFound,
    409: conflictResponse('Host key has not been verified yet (HOST_KEY_UNVERIFIED)'),
    502: badGateway
  }
})

registry.registerPath({
  method: 'get',
  path: '/hosts/{id}/sftp/download',
  tags: ['SFTP'],
  summary: 'Download a remote file as an attachment stream',
  security,
  request: { params: hostIdParam, query: DownloadSftpQuerySchema },
  responses: {
    200: {
      description: 'Binary file stream',
      content: {
        'application/octet-stream': {
          schema: z.string().meta({ format: 'binary' })
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token'),
    403: forbidden,
    404: notFound,
    409: conflictResponse('Host key has not been verified yet (HOST_KEY_UNVERIFIED)'),
    502: badGateway
  }
})

registry.registerPath({
  method: 'post',
  path: '/hosts/{id}/sftp/upload',
  tags: ['SFTP'],
  summary: 'Upload one or more files to a remote directory via multipart/form-data',
  security,
  request: {
    params: hostIdParam,
    query: UploadSftpQuerySchema,
    body: {
      required: true,
      content: {
        'multipart/form-data': {
          schema: z.object({
            files: z.any().meta({ description: 'One or more files to upload' })
          })
        }
      }
    }
  },
  responses: {
    201: {
      description: 'Files uploaded',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({
              targetDir: z.string().meta({ example: '/home/dev' }),
              uploaded: z.array(z.string()).meta({ example: ['/home/dev/report.pdf'] })
            }),
            '/hosts/{id}/sftp/upload',
            201,
            'Files uploaded successfully'
          )
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token'),
    403: forbidden,
    404: notFound,
    409: conflictResponse('Host key has not been verified yet (HOST_KEY_UNVERIFIED)'),
    502: badGateway
  }
})

registry.registerPath({
  method: 'post',
  path: '/hosts/{id}/sftp/mkdir',
  tags: ['SFTP'],
  summary: 'Create a remote directory',
  security,
  request: { params: hostIdParam, ...jsonBody(MkdirSftpBodySchema) },
  responses: {
    201: {
      description: 'Directory created',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({ path: z.string().meta({ example: '/home/dev/new-folder' }) }),
            '/hosts/{id}/sftp/mkdir',
            201,
            'Directory created successfully'
          )
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token'),
    403: forbidden,
    404: notFound,
    409: conflictResponse('Host key has not been verified yet (HOST_KEY_UNVERIFIED)'),
    422: validationErrorResponse(),
    502: badGateway
  }
})

registry.registerPath({
  method: 'patch',
  path: '/hosts/{id}/sftp/rename',
  tags: ['SFTP'],
  summary: 'Rename or move a remote file or directory',
  security,
  request: { params: hostIdParam, ...jsonBody(RenameSftpBodySchema) },
  responses: {
    200: {
      description: 'Entry renamed',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({
              from: z.string().meta({ example: '/home/dev/old.txt' }),
              to: z.string().meta({ example: '/home/dev/new.txt' })
            }),
            '/hosts/{id}/sftp/rename',
            200,
            'Entry renamed successfully'
          )
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token'),
    403: forbidden,
    404: notFound,
    409: conflictResponse('Host key has not been verified yet (HOST_KEY_UNVERIFIED)'),
    422: validationErrorResponse(),
    502: badGateway
  }
})

registry.registerPath({
  method: 'delete',
  path: '/hosts/{id}/sftp',
  tags: ['SFTP'],
  summary: 'Delete a remote file or directory',
  security,
  request: { params: hostIdParam, query: DeleteSftpQuerySchema },
  responses: {
    200: {
      description: 'Entry deleted',
      content: {
        'application/json': {
          schema: successWrapper(
            z.object({ path: z.string().meta({ example: '/home/dev/old.txt' }) }),
            '/hosts/{id}/sftp',
            200,
            'Entry deleted successfully'
          )
        }
      }
    },
    401: unauthorizedResponse('Missing or invalid access token'),
    403: forbidden,
    404: notFound,
    409: conflictResponse('Host key has not been verified yet (HOST_KEY_UNVERIFIED)'),
    422: validationErrorResponse(),
    502: badGateway
  }
})
