import crypto from 'node:crypto'

import axios, { AxiosError } from 'axios'
import NodeCache from 'node-cache'

import env from '@common/config/env'
import logger from '@common/config/logger'
import { BadRequestError, ConflictError, UnauthorizedError } from '@common/errors'
import { CryptoService } from '@common/services'
import { maskSecrets } from '@common/utils/mask-secrets'

import GeneratorIntegrationRepository from './generator-integration.repository'
import { validateGeneratedFiles } from './generator-validator'

import type { CheckGitHubConflictsBody, CreateGitHubPrBody } from './dto'

const oauthStates = new NodeCache({ stdTTL: 600, checkperiod: 120, useClones: false })

export interface GitHubConnectionStatus {
  configured: boolean
  connected: boolean
  username: string | null
  scopes: string | null
  connectedAt: string | null
}

export interface GitHubFileConflict {
  path: string
  existingContent: string
  proposedContent: string
  diff: string
}

export interface GitHubConflictCheckResult {
  repo: string
  baseBranch: string
  conflicts: GitHubFileConflict[]
}

export interface GitHubPullRequestResult {
  prUrl: string
  prNumber: number
  branchName: string
  baseBranch: string
  committedFiles: string[]
  skippedFiles: string[]
}

export interface GitHubHttpRequest {
  method: 'GET' | 'POST' | 'DELETE'
  url: string
  headers?: Record<string, string>
  data?: unknown
}

export interface GitHubHttpResponse {
  status: number
  data: unknown
}

export type GitHubHttpTransport = (req: GitHubHttpRequest) => Promise<GitHubHttpResponse>

const defaultGitHubTransport: GitHubHttpTransport = async (req) => {
  const res = await axios.request({
    method: req.method,
    url: req.url,
    headers: req.headers,
    data: req.data,
    timeout: 15_000,
    validateStatus: () => true
  })
  return { status: res.status, data: res.data }
}

/**
 * Parses `owner/repo`, `https://github.com/owner/repo(.git)`, or `git@github.com:owner/repo(.git)`.
 */
export function parseGitHubRepoSlug(raw: string): { owner: string; repo: string; fullName: string } {
  const trimmed = raw.trim()

  const sshMatch = trimmed.match(/^git@github\.com:([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?$/i)
  if (sshMatch) {
    return { owner: sshMatch[1], repo: sshMatch[2], fullName: `${sshMatch[1]}/${sshMatch[2]}` }
  }

  const httpsMatch = trimmed.match(/^https?:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/i)
  if (httpsMatch) {
    return { owner: httpsMatch[1], repo: httpsMatch[2], fullName: `${httpsMatch[1]}/${httpsMatch[2]}` }
  }

  const slugMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/)
  if (slugMatch && slugMatch[2] !== '.git') {
    const cleanRepo = slugMatch[2].replace(/\.git$/i, '')
    return { owner: slugMatch[1], repo: cleanRepo, fullName: `${slugMatch[1]}/${cleanRepo}` }
  }

  throw new BadRequestError('Invalid GitHub repository format. Expected "owner/repo" or GitHub URL.')
}

/**
 * Produces a concise unified diff (`--- a/path` / `+++ b/path`) between existing and proposed file contents.
 */
export function computeUnifiedDiff(filePath: string, existingContent: string, proposedContent: string): string {
  const oldLines = existingContent.replace(/\r\n/g, '\n').split('\n')
  const newLines = proposedContent.replace(/\r\n/g, '\n').split('\n')

  const out: string[] = [`--- a/${filePath}`, `+++ b/${filePath}`]

  // Simple LCS matrix when total lines are modest; line-by-line fallback for huge files.
  if (oldLines.length * newLines.length <= 250_000) {
    const m = oldLines.length
    const n = newLines.length
    const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1))

    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        dp[i][j] = oldLines[i] === newLines[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
      }
    }

    out.push(`@@ -1,${m} +1,${n} @@`)
    let i = 0
    let j = 0
    while (i < m && j < n) {
      if (oldLines[i] === newLines[j]) {
        out.push(` ${oldLines[i]}`)
        i++
        j++
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        out.push(`-${oldLines[i]}`)
        i++
      } else {
        out.push(`+${newLines[j]}`)
        j++
      }
    }
    while (i < m) {
      out.push(`-${oldLines[i++]}`)
    }
    while (j < n) {
      out.push(`+${newLines[j++]}`)
    }
    return out.join('\n')
  }

  out.push(`@@ -1,${oldLines.length} +1,${newLines.length} @@`)
  for (const line of oldLines) out.push(`-${line}`)
  for (const line of newLines) out.push(`+${line}`)
  return out.join('\n')
}

const isRecord = (val: unknown): val is Record<string, unknown> =>
  Boolean(val && typeof val === 'object' && !Array.isArray(val))

const resolveCallbackUrl = (): string => {
  if (env.GITHUB_CALLBACK_URL && env.GITHUB_CALLBACK_URL.trim().length > 0) {
    return env.GITHUB_CALLBACK_URL.trim()
  }
  return `${env.CLIENT_URL.replace(/\/+$/, '')}/generator`
}

class GitHubPrService {
  private static transport: GitHubHttpTransport = defaultGitHubTransport

  static setTransportForTests(customTransport: GitHubHttpTransport | null): void {
    this.transport = customTransport ?? defaultGitHubTransport
  }

  static clearStateCacheForTests(): void {
    oauthStates.flushAll()
  }

  static isOAuthConfigured(): boolean {
    return Boolean(env.GITHUB_CLIENT_ID.trim() && env.GITHUB_CLIENT_SECRET.trim())
  }

  static async getStatus(userId: string): Promise<GitHubConnectionStatus> {
    const integration = await GeneratorIntegrationRepository.findByUserId(userId)
    const connected = Boolean(integration?.githubEncryptedToken)
    return {
      configured: this.isOAuthConfigured(),
      connected,
      username: connected ? (integration?.githubUsername ?? null) : null,
      scopes: connected ? (integration?.githubScopes ?? null) : null,
      connectedAt: connected && integration?.githubConnectedAt ? integration.githubConnectedAt.toISOString() : null
    }
  }

  static getAuthorizeUrl(userId: string, includePrivateRepos = false): { url: string } {
    if (!this.isOAuthConfigured()) {
      throw new BadRequestError(
        'GitHub OAuth App is not configured on this server (GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET)'
      )
    }

    const state = crypto.randomBytes(24).toString('hex')
    // Minimal OAuth scope: `public_repo` by default; `repo` only when private repositories are explicitly requested.
    const scope = includePrivateRepos ? 'repo' : 'public_repo'
    oauthStates.set(state, { userId, scope })

    const params = new URLSearchParams({
      client_id: env.GITHUB_CLIENT_ID.trim(),
      redirect_uri: resolveCallbackUrl(),
      scope,
      state
    })

    return { url: `https://github.com/login/oauth/authorize?${params.toString()}` }
  }

  static async handleOAuthCallback(userId: string, code: string, state: string): Promise<GitHubConnectionStatus> {
    if (!this.isOAuthConfigured()) {
      throw new BadRequestError('GitHub OAuth App is not configured')
    }

    const stateData = oauthStates.take<{ userId: string; scope: string }>(state)
    if (!stateData || stateData.userId !== userId) {
      throw new UnauthorizedError('Invalid or expired GitHub OAuth state')
    }

    const tokenRes = await this.transport({
      method: 'POST',
      url: 'https://github.com/login/oauth/access_token',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      data: {
        client_id: env.GITHUB_CLIENT_ID.trim(),
        client_secret: env.GITHUB_CLIENT_SECRET.trim(),
        code,
        redirect_uri: resolveCallbackUrl()
      }
    })

    const tokenPayload = isRecord(tokenRes.data) ? tokenRes.data : {}
    const accessToken = typeof tokenPayload.access_token === 'string' ? tokenPayload.access_token.trim() : ''
    const grantedScope = typeof tokenPayload.scope === 'string' ? tokenPayload.scope : stateData.scope

    if (!accessToken) {
      throw new UnauthorizedError('Failed to exchange GitHub authorization code')
    }

    const userRes = await this.transport({
      method: 'GET',
      url: 'https://api.github.com/user',
      headers: this.githubHeaders(accessToken)
    })

    if (userRes.status !== 200 || !isRecord(userRes.data) || typeof userRes.data.login !== 'string') {
      throw new UnauthorizedError('Unable to verify GitHub account')
    }

    const encrypted = CryptoService.encrypt(accessToken)
    const now = new Date()

    await GeneratorIntegrationRepository.upsertForUser(userId, {
      githubEncryptedToken: encrypted,
      githubUsername: userRes.data.login,
      githubScopes: grantedScope,
      githubConnectedAt: now
    })

    return {
      configured: true,
      connected: true,
      username: userRes.data.login,
      scopes: grantedScope,
      connectedAt: now.toISOString()
    }
  }

  /**
   * Revokes the GitHub OAuth grant (best-effort) and wipes all stored GitHub credentials for the user (C06).
   */
  static async revoke(userId: string): Promise<void> {
    const integration = await GeneratorIntegrationRepository.findByUserId(userId)
    if (!integration) return

    if (integration.githubEncryptedToken && this.isOAuthConfigured()) {
      try {
        const plainToken = CryptoService.decrypt(integration.githubEncryptedToken)
        const basicAuth = Buffer.from(`${env.GITHUB_CLIENT_ID.trim()}:${env.GITHUB_CLIENT_SECRET.trim()}`).toString(
          'base64'
        )
        await this.transport({
          method: 'DELETE',
          url: `https://api.github.com/applications/${encodeURIComponent(env.GITHUB_CLIENT_ID.trim())}/token`,
          headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Basic ${basicAuth}`,
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': 'ShellDeck-CI-Generator'
          },
          data: { access_token: plainToken }
        })
      } catch (err) {
        logger.warn(
          { userId, err: err instanceof AxiosError ? err.code : 'revoke_failed' },
          'Best-effort remote GitHub token revocation failed; wiping local token'
        )
      }
    }

    // If AI integration is also unused, remove the entire integration row cleanly.
    if (!integration.aiEnabled && !integration.aiEncryptedApiKey) {
      await GeneratorIntegrationRepository.deleteByUserId(userId)
      return
    }

    await GeneratorIntegrationRepository.upsertForUser(userId, {
      githubEncryptedToken: null,
      githubUsername: null,
      githubScopes: null,
      githubConnectedAt: null
    })
  }

  static async checkConflicts(userId: string, body: CheckGitHubConflictsBody): Promise<GitHubConflictCheckResult> {
    const token = await this.requireDecryptedToken(userId)
    const { owner, repo, fullName } = parseGitHubRepoSlug(body.repo)

    const targetBranch = body.baseBranch ?? (await this.fetchDefaultBranch(owner, repo, token))
    const conflicts = await this.inspectExistingFiles(owner, repo, targetBranch, body.files, token)

    return {
      repo: fullName,
      baseBranch: targetBranch,
      conflicts
    }
  }

  static async createPullRequest(userId: string, body: CreateGitHubPrBody): Promise<GitHubPullRequestResult> {
    const validation = validateGeneratedFiles(body.files)
    if (!validation.valid) {
      throw new BadRequestError(
        `Refusing to commit invalid CI/CD files: ${validation.issues.map((i) => `${i.path} (${i.message})`).join('; ')}`
      )
    }

    const token = await this.requireDecryptedToken(userId)
    const { owner, repo } = parseGitHubRepoSlug(body.repo)

    try {
      const baseBranch = body.baseBranch ?? (await this.fetchDefaultBranch(owner, repo, token))
      const conflicts = await this.inspectExistingFiles(owner, repo, baseBranch, body.files, token)

      const overwriteSet = new Set(body.overwritePaths)
      const skipSet = new Set(body.skipPaths)

      // Never overwrite an existing file unless explicitly listed in overwritePaths or skipPaths.
      const unresolved = conflicts.filter((c) => !overwriteSet.has(c.path) && !skipSet.has(c.path))
      if (unresolved.length > 0) {
        throw new ConflictError(
          `Existing files detected on ${baseBranch}: ${unresolved.map((u) => u.path).join(', ')}. Review diffs and choose overwrite or skip.`
        )
      }

      const filesToCommit = body.files.filter((f) => !skipSet.has(f.path))
      const skippedFiles = body.files.filter((f) => skipSet.has(f.path)).map((f) => f.path)

      if (filesToCommit.length === 0) {
        throw new BadRequestError('All generated files were skipped; nothing left to commit.')
      }

      // 1. Get base branch HEAD commit SHA & base tree SHA
      const refRes = await this.transport({
        method: 'GET',
        url: `https://api.github.com/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(baseBranch)}`,
        headers: this.githubHeaders(token)
      })
      if (refRes.status !== 200 || !isRecord(refRes.data) || !isRecord(refRes.data.object)) {
        throw new BadRequestError(`Unable to locate base branch "${baseBranch}" on ${owner}/${repo}`)
      }
      const baseCommitSha = String(refRes.data.object.sha)

      const baseCommitRes = await this.transport({
        method: 'GET',
        url: `https://api.github.com/repos/${owner}/${repo}/git/commits/${baseCommitSha}`,
        headers: this.githubHeaders(token)
      })
      if (baseCommitRes.status !== 200 || !isRecord(baseCommitRes.data) || !isRecord(baseCommitRes.data.tree)) {
        throw new BadRequestError('Unable to read base commit tree from GitHub')
      }
      const baseTreeSha = String(baseCommitRes.data.tree.sha)

      // 2. Determine target branch name (`shelldeck/ci-setup` or unique suffix if already exists)
      let targetBranch = body.branchName || 'shelldeck/ci-setup'
      const existingBranchCheck = await this.transport({
        method: 'GET',
        url: `https://api.github.com/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(targetBranch)}`,
        headers: this.githubHeaders(token)
      })
      if (existingBranchCheck.status === 200) {
        targetBranch = `${targetBranch}-${Math.floor(Date.now() / 1000)}`
      }

      // 3. Create blobs & Git tree
      const treeEntries: Array<{ path: string; mode: '100644'; type: 'blob'; sha: string }> = []
      for (const file of filesToCommit) {
        const blobRes = await this.transport({
          method: 'POST',
          url: `https://api.github.com/repos/${owner}/${repo}/git/blobs`,
          headers: this.githubHeaders(token),
          data: {
            content: Buffer.from(file.content, 'utf8').toString('base64'),
            encoding: 'base64'
          }
        })
        if (blobRes.status !== 201 || !isRecord(blobRes.data) || typeof blobRes.data.sha !== 'string') {
          throw new BadRequestError(`Failed to create Git blob for ${file.path}`)
        }
        treeEntries.push({
          path: file.path,
          mode: '100644',
          type: 'blob',
          sha: blobRes.data.sha
        })
      }

      const treeRes = await this.transport({
        method: 'POST',
        url: `https://api.github.com/repos/${owner}/${repo}/git/trees`,
        headers: this.githubHeaders(token),
        data: {
          base_tree: baseTreeSha,
          tree: treeEntries
        }
      })
      if (treeRes.status !== 201 || !isRecord(treeRes.data) || typeof treeRes.data.sha !== 'string') {
        throw new BadRequestError('Failed to create Git tree on GitHub')
      }

      // 4. Create commit
      const newCommitRes = await this.transport({
        method: 'POST',
        url: `https://api.github.com/repos/${owner}/${repo}/git/commits`,
        headers: this.githubHeaders(token),
        data: {
          message: body.title,
          tree: treeRes.data.sha,
          parents: [baseCommitSha]
        }
      })
      if (newCommitRes.status !== 201 || !isRecord(newCommitRes.data) || typeof newCommitRes.data.sha !== 'string') {
        throw new BadRequestError('Failed to create Git commit on GitHub')
      }

      // 5. Create branch ref
      const createRefRes = await this.transport({
        method: 'POST',
        url: `https://api.github.com/repos/${owner}/${repo}/git/refs`,
        headers: this.githubHeaders(token),
        data: {
          ref: `refs/heads/${targetBranch}`,
          sha: newCommitRes.data.sha
        }
      })
      if (createRefRes.status !== 201) {
        throw new BadRequestError(
          `Failed to create branch "${targetBranch}" on GitHub (check token repository permissions)`
        )
      }

      // 6. Open Pull Request
      const prRes = await this.transport({
        method: 'POST',
        url: `https://api.github.com/repos/${owner}/${repo}/pulls`,
        headers: this.githubHeaders(token),
        data: {
          title: body.title,
          head: targetBranch,
          base: baseBranch,
          body: body.body
        }
      })
      if (prRes.status !== 201 || !isRecord(prRes.data) || typeof prRes.data.html_url !== 'string') {
        throw new BadRequestError('Branch created, but failed to open Pull Request on GitHub')
      }

      return {
        prUrl: prRes.data.html_url,
        prNumber: Number(prRes.data.number ?? 0),
        branchName: targetBranch,
        baseBranch,
        committedFiles: filesToCommit.map((f) => f.path),
        skippedFiles
      }
    } catch (err) {
      if (err instanceof BadRequestError || err instanceof ConflictError || err instanceof UnauthorizedError) {
        throw err
      }
      const safeMessage = maskSecrets(err instanceof Error ? err.message : 'GitHub request failed', [token])
      throw new BadRequestError(`GitHub operation failed: ${safeMessage}`)
    }
  }

  private static githubHeaders(token: string): Record<string, string> {
    return {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'ShellDeck-CI-Generator'
    }
  }

  private static async requireDecryptedToken(userId: string): Promise<string> {
    const integration = await GeneratorIntegrationRepository.findByUserId(userId)
    if (!integration?.githubEncryptedToken) {
      throw new UnauthorizedError('GitHub account is not connected')
    }
    try {
      return CryptoService.decrypt(integration.githubEncryptedToken)
    } catch {
      throw new UnauthorizedError('Stored GitHub token could not be decrypted; please reconnect GitHub')
    }
  }

  private static async fetchDefaultBranch(owner: string, repo: string, token: string): Promise<string> {
    const res = await this.transport({
      method: 'GET',
      url: `https://api.github.com/repos/${owner}/${repo}`,
      headers: this.githubHeaders(token)
    })
    if (res.status === 404) {
      throw new BadRequestError(`Repository "${owner}/${repo}" not found or inaccessible with current GitHub token`)
    }
    if (res.status !== 200 || !isRecord(res.data) || typeof res.data.default_branch !== 'string') {
      throw new BadRequestError(`Unable to inspect repository "${owner}/${repo}"`)
    }
    return res.data.default_branch
  }

  private static async inspectExistingFiles(
    owner: string,
    repo: string,
    branch: string,
    files: Array<{ path: string; content: string }>,
    token: string
  ): Promise<GitHubFileConflict[]> {
    const conflicts: GitHubFileConflict[] = []

    for (const file of files) {
      const encodedPath = file.path
        .split('/')
        .map((seg) => encodeURIComponent(seg))
        .join('/')
      const res = await this.transport({
        method: 'GET',
        url: `https://api.github.com/repos/${owner}/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`,
        headers: this.githubHeaders(token)
      })

      if (res.status === 200 && isRecord(res.data) && typeof res.data.content === 'string') {
        const existingContent = Buffer.from(res.data.content.replace(/\s+/g, ''), 'base64').toString('utf8')
        if (existingContent.replace(/\r\n/g, '\n') !== file.content.replace(/\r\n/g, '\n')) {
          conflicts.push({
            path: file.path,
            existingContent,
            proposedContent: file.content,
            diff: computeUnifiedDiff(file.path, existingContent, file.content)
          })
        } else {
          // Even if identical, report so we never blindly overwrite without explicit user choice.
          conflicts.push({
            path: file.path,
            existingContent,
            proposedContent: file.content,
            diff: `--- a/${file.path}\n+++ b/${file.path}\n@@ identical content @@`
          })
        }
      }
    }

    return conflicts
  }
}

export default GitHubPrService
