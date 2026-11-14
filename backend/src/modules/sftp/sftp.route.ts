import fs from 'node:fs'
import os from 'node:os'

import { NextFunction, Request, Response, Router } from 'express'
import multer, { MulterError } from 'multer'

import env from '@common/config/env'
import { BadRequestError } from '@common/errors'
import { validateBody, validateQuery } from '@common/middlewares'

import {
  DeleteSftpQuerySchema,
  DownloadSftpQuerySchema,
  ListSftpQuerySchema,
  MkdirSftpBodySchema,
  RenameSftpBodySchema,
  UploadSftpQuerySchema
} from './dto'
import SftpController from './sftp.controller'

const router = Router({ mergeParams: true })

const upload = multer({
  dest: os.tmpdir(),
  limits: {
    fileSize: env.SFTP_MAX_UPLOAD_MB * 1024 * 1024,
    files: 20
  }
})

function uploadMiddleware(req: Request, res: Response, next: NextFunction) {
  upload.any()(req, res, async (err: unknown) => {
    if (!err) return next()

    // Clean up any partial files written before the error
    const files = Array.isArray(req.files) ? req.files : req.file ? [req.file] : []
    await Promise.allSettled(files.map((f) => fs.promises.unlink(f.path)))

    if (err instanceof MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(new BadRequestError(`Uploaded file exceeds maximum size of ${env.SFTP_MAX_UPLOAD_MB} MB`))
      }
      return next(new BadRequestError(err.message))
    }
    return next(err)
  })
}

router.get('/list', validateQuery(ListSftpQuerySchema), SftpController.list)
router.get('/download', validateQuery(DownloadSftpQuerySchema), SftpController.download)
router.post('/upload', validateQuery(UploadSftpQuerySchema), uploadMiddleware, SftpController.upload)
router.post('/mkdir', validateBody(MkdirSftpBodySchema), SftpController.mkdir)
router.patch('/rename', validateBody(RenameSftpBodySchema), SftpController.rename)
router.delete('/', validateQuery(DeleteSftpQuerySchema), SftpController.remove)

export default router
