import { afterEach, describe, expect, it, vi } from 'vitest'

import { USER_ROLE } from '@common/constants'
import { ForbiddenError } from '@common/errors'
import AuthMiddleware from '@common/middlewares/auth.middleware'

import { recordAudit, registerAuditSink } from './audit.bus'
import AuditService, { sanitizeAuditMetadata } from './audit.service'

import type { NextFunction, Request, Response } from 'express'

const mockCreatedAuditRows: Array<Record<string, unknown>> = []

vi.mock('@modules/audit/audit.repository', () => ({
  default: {
    create: vi.fn(async (data: Record<string, unknown>) => {
      const row = { id: `audit-${mockCreatedAuditRows.length + 1}`, createdAt: new Date(), ...data }
      mockCreatedAuditRows.push(row)
      return row
    }),
    findPaginated: vi.fn(async (opts: { userId?: string; limit: number; offset: number }) => {
      const filtered = opts.userId ? mockCreatedAuditRows.filter((r) => r.userId === opts.userId) : mockCreatedAuditRows
      return [filtered, filtered.length]
    })
  }
}))

const runMiddleware = (
  mw: (req: Request, res: Response, next: NextFunction) => void,
  reqPartial: Partial<Request>
): unknown => {
  let capturedErr: unknown = null
  mw(reqPartial as Request, {} as Response, (err?: unknown) => {
    capturedErr = err ?? null
  })
  return capturedErr
}

describe('Roles & Audit Logs (X02)', () => {
  afterEach(() => {
    registerAuditSink(null)
    mockCreatedAuditRows.length = 0
  })

  it('allows viewer to read metrics/logs and issue read-only log tickets, but blocks terminal & deploy', () => {
    const viewerUser = { id: 'viewer-1', email: 'viewer@example.com', role: USER_ROLE.VIEWER }

    // Allowed: GET metrics
    expect(
      runMiddleware(AuthMiddleware.enforceViewerReadOnly, {
        method: 'GET',
        originalUrl: '/api/v1/hosts/123/metrics?range=1h',
        user: viewerUser
      })
    ).toBeNull()

    // Allowed: POST /api/v1/logs/tickets (read-only live log viewer)
    expect(
      runMiddleware(AuthMiddleware.enforceViewerReadOnly, {
        method: 'POST',
        originalUrl: '/api/v1/logs/tickets',
        user: viewerUser
      })
    ).toBeNull()

    // Blocked: POST /api/v1/terminal/tickets
    expect(
      runMiddleware(AuthMiddleware.enforceViewerReadOnly, {
        method: 'POST',
        originalUrl: '/api/v1/terminal/tickets',
        user: viewerUser
      })
    ).toBeInstanceOf(ForbiddenError)

    // Blocked: POST /api/v1/projects/:id/deploy
    expect(
      runMiddleware(AuthMiddleware.enforceViewerReadOnly, {
        method: 'POST',
        originalUrl: '/api/v1/projects/11111111-2222-4333-8444-555555555555/deploy',
        user: viewerUser
      })
    ).toBeInstanceOf(ForbiddenError)

    // Operator is allowed
    expect(
      runMiddleware(AuthMiddleware.enforceViewerReadOnly, {
        method: 'POST',
        originalUrl: '/api/v1/terminal/tickets',
        user: { id: 'op-1', email: 'op@example.com', role: USER_ROLE.OPERATOR }
      })
    ).toBeNull()
  })

  it('sanitizes secret-looking metadata keys, persists audit events, and restricts scope=all to admins', async () => {
    registerAuditSink((evt) => AuditService.persist(evt))

    const cleaned = sanitizeAuditMetadata({
      changedKeys: ['PORT'],
      webhookSecret: 'should-never-be-stored',
      nested: { apiToken: 'secret-tok', count: 2 }
    })
    expect(cleaned).toEqual({
      changedKeys: ['PORT'],
      webhookSecret: '[REDACTED]',
      nested: { apiToken: '[REDACTED]', count: 2 }
    })

    await recordAudit({
      userId: 'op-1',
      actorEmail: 'op@example.com',
      action: 'deploy.trigger',
      targetType: 'deployment',
      targetId: 'dep-1',
      targetLabel: 'web-app',
      metadata: { branch: 'main' }
    })

    expect(mockCreatedAuditRows).toHaveLength(1)

    // Operator cannot request scope=all
    await expect(
      AuditService.listAuditLogs({ id: 'op-1', role: USER_ROLE.OPERATOR }, { limit: 20, offset: 0, scope: 'all' })
    ).rejects.toBeInstanceOf(ForbiddenError)

    // Admin can request scope=all
    const allLogs = await AuditService.listAuditLogs(
      { id: 'admin-1', role: USER_ROLE.ADMIN },
      { limit: 20, offset: 0, scope: 'all' }
    )
    expect(allLogs.entries).toHaveLength(1)
    expect(allLogs.entries[0].action).toBe('deploy.trigger')
  })
})
