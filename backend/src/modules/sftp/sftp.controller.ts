import { Request, Response } from 'express'

import {
  DeleteSftpQuerySchema,
  DownloadSftpQuerySchema,
  ListSftpQuerySchema,
  MkdirSftpBody,
  RenameSftpBody,
  UploadSftpQuerySchema
} from './dto'
import SftpService, { mapSftpError } from './sftp.service'

class SftpController {
  static async list(req: Request, res: Response) {
    const query = ListSftpQuerySchema.parse(req.query)
    const listing = await SftpService.list(req.params.id as string, req.user!.id, query.path)
    return res.ok(listing, { message: 'Directory listing retrieved successfully' })
  }

  static async download(req: Request, res: Response) {
    const query = DownloadSftpQuerySchema.parse(req.query)
    const { stream, filename, size, close } = await SftpService.openDownloadStream(
      req.params.id as string,
      req.user!.id,
      query.path
    )

    const encodedFilename = encodeURIComponent(filename)
    res.setHeader('Content-Type', 'application/octet-stream')
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename.replace(/["\\]/g, '_')}"; filename*=UTF-8''${encodedFilename}`
    )
    if (size >= 0) {
      res.setHeader('Content-Length', String(size))
    }

    res.once('close', close)
    stream.once('error', (err) => {
      close()
      if (!res.headersSent) {
        const mapped = mapSftpError(err)
        res.fail({ statusCode: mapped.statusCode, message: mapped.message, errors: mapped.errors })
      } else {
        res.destroy(err)
      }
    })

    stream.pipe(res)
  }

  static async upload(req: Request, res: Response) {
    const query = UploadSftpQuerySchema.parse(req.query)
    const rawFiles = req.files
    const files: Express.Multer.File[] = Array.isArray(rawFiles) ? rawFiles : req.file ? [req.file] : []

    const result = await SftpService.uploadFiles(req.params.id as string, req.user!.id, query.path, files)
    return res.created(result, { message: 'Files uploaded successfully' })
  }

  static async mkdir(req: Request, res: Response) {
    const body = req.body as MkdirSftpBody
    const result = await SftpService.mkdir(req.params.id as string, req.user!.id, body.path)
    return res.created(result, { message: 'Directory created successfully' })
  }

  static async rename(req: Request, res: Response) {
    const body = req.body as RenameSftpBody
    const result = await SftpService.rename(req.params.id as string, req.user!.id, body.from, body.to)
    return res.ok(result, { message: 'Entry renamed successfully' })
  }

  static async remove(req: Request, res: Response) {
    const query = DeleteSftpQuerySchema.parse(req.query)
    const result = await SftpService.remove(req.params.id as string, req.user!.id, query.path, query.recursive)
    return res.ok(result, { message: 'Entry deleted successfully' })
  }
}

export default SftpController
