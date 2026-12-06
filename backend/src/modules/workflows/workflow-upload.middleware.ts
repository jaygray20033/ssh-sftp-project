import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import multer from 'multer'

import { BadRequestError } from '@common/errors'

import type { NextFunction, Request, Response } from 'express'

const MAX_WORKFLOW_ZIP_BYTES = 150 * 1024 * 1024
const uploadDir = path.join(os.tmpdir(), 'shelldeck-workflow-zip')

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdir(uploadDir, { recursive: true }, (err) => cb(err, uploadDir))
  },
  filename: (_req, _file, cb) => cb(null, `wf-${Date.now()}-${Math.random().toString(36).slice(2)}.zip`)
})

const upload = multer({
  storage,
  limits: { fileSize: MAX_WORKFLOW_ZIP_BYTES }
})

export const workflowZipUploadMiddleware = (req: Request, res: Response, next: NextFunction) => {
  upload.single('archive')(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      const msg =
        err.code === 'LIMIT_FILE_SIZE' ? 'Project archive exceeds 150 MB limit' : `Archive upload failed: ${err.code}`
      return next(new BadRequestError(msg))
    }
    if (err) return next(err)
    if (!req.file) return next(new BadRequestError('Missing project .zip file under field "archive"'))
    next()
  })
}
