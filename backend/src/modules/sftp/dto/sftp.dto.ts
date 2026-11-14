import { z } from 'zod/v4'

const safePathSchema = z
  .string()
  .max(4096, 'Path must not exceed 4096 characters')
  .refine((val) => !val.includes('\0'), 'Path must not contain NUL bytes')

export const ListSftpQuerySchema = z.object({
  path: safePathSchema.optional().default('')
})
export type ListSftpQuery = z.infer<typeof ListSftpQuerySchema>

export const DownloadSftpQuerySchema = z.object({
  path: safePathSchema.min(1, 'Path is required')
})
export type DownloadSftpQuery = z.infer<typeof DownloadSftpQuerySchema>

export const UploadSftpQuerySchema = z.object({
  path: safePathSchema.optional().default('')
})
export type UploadSftpQuery = z.infer<typeof UploadSftpQuerySchema>

export const MkdirSftpBodySchema = z.object({
  path: safePathSchema.min(1, 'Directory path is required')
})
export type MkdirSftpBody = z.infer<typeof MkdirSftpBodySchema>

export const RenameSftpBodySchema = z.object({
  from: safePathSchema.min(1, 'Source path is required'),
  to: safePathSchema.min(1, 'Destination path is required')
})
export type RenameSftpBody = z.infer<typeof RenameSftpBodySchema>

export const DeleteSftpQuerySchema = z.object({
  path: safePathSchema.min(1, 'Path is required'),
  recursive: z
    .preprocess((val) => {
      if (typeof val === 'boolean') return val
      if (typeof val === 'string') return val.toLowerCase() === 'true' || val === '1'
      return false
    }, z.boolean())
    .default(false)
})
export type DeleteSftpQuery = z.infer<typeof DeleteSftpQuerySchema>
