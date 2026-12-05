import { NextFunction, Request, Response } from 'express'

import { REFRESH_TOKEN_COOKIE_NAME, USER_ROLE, type UserRole } from '@common/constants'
import { ForbiddenError, UnauthorizedError } from '@common/errors'
import { JWTService } from '@common/services'

const normalizeRole = (rawRole: string | undefined): UserRole => {
  if (rawRole === USER_ROLE.ADMIN) return USER_ROLE.ADMIN
  if (rawRole === USER_ROLE.VIEWER) return USER_ROLE.VIEWER
  // Treat legacy 'user' tokens issued prior to X02 migration as 'operator'.
  return USER_ROLE.OPERATOR
}

// Read-only POST endpoints allowed for `viewer` role (issuing one-time tickets to watch logs).
const VIEWER_ALLOWED_POST_PATHS: RegExp[] = [
  /^\/api\/v1\/logs\/tickets\/?$/,
  /^\/api\/v1\/deployments\/[0-9a-f-]{36}\/tickets\/?$/i
]

class AuthMiddleware {
  static authenticate(req: Request, _res: Response, next: NextFunction) {
    const authHeader = req.headers.authorization

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next(new UnauthorizedError('Invalid or expired access token'))
    }

    const token = authHeader.split(' ')[1]

    try {
      const payload = JWTService.verifyAccessToken(token)

      req.user = {
        id: payload.sub,
        email: payload.email,
        role: normalizeRole(payload.role)
      }
      return next()
    } catch {
      return next(new UnauthorizedError('Invalid or expired access token'))
    }
  }

  static authenticateRefreshToken(req: Request, _res: Response, next: NextFunction) {
    const refreshToken = req.cookies[REFRESH_TOKEN_COOKIE_NAME]
    if (!refreshToken) return next(new UnauthorizedError('Invalid or expired refresh token'))

    try {
      const payload = JWTService.verifyRefreshToken(refreshToken)

      req.refreshUserId = payload.sub

      return next()
    } catch {
      return next(new UnauthorizedError('Invalid or expired refresh token'))
    }
  }

  static authorize(roles: string[]) {
    return (req: Request, _res: Response, next: NextFunction) => {
      if (!req.user) {
        return next(new UnauthorizedError('Unauthorized'))
      }

      if (!roles.includes(req.user.role)) {
        return next(new ForbiddenError('Forbidden'))
      }

      next()
    }
  }

  static requireOperator = AuthMiddleware.authorize([USER_ROLE.ADMIN, USER_ROLE.OPERATOR])

  static requireAdmin = AuthMiddleware.authorize([USER_ROLE.ADMIN])

  /**
   * Enforces X02 read-only policy for `viewer` users:
   * - Allows GET / HEAD / OPTIONS for viewing metrics, logs, status, and history.
   * - Allows read-only log stream ticket issuance (`POST /logs/tickets`, `POST /deployments/:id/tickets`).
   * - Blocks terminal sessions, deployments, SFTP mutations, snippet execution, and config edits with 403.
   */
  static enforceViewerReadOnly(req: Request, _res: Response, next: NextFunction) {
    if (!req.user) {
      return next(new UnauthorizedError('Unauthorized'))
    }

    if (req.user.role !== USER_ROLE.VIEWER) {
      return next()
    }

    const method = req.method.toUpperCase()
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      return next()
    }

    if (method === 'POST') {
      const fullPath = req.originalUrl.split('?')[0]
      if (VIEWER_ALLOWED_POST_PATHS.some((pattern) => pattern.test(fullPath))) {
        return next()
      }
    }

    return next(new ForbiddenError('Viewer role is read-only and cannot perform this action'))
  }
}

export default AuthMiddleware
