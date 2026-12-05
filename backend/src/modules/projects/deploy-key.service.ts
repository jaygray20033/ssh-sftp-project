import { BadRequestError } from '@common/errors'
import { shellQuote } from '@common/utils/shell-quote'
import { execStream } from '@common/utils/ssh-exec-stream'

import SshService from '@modules/hosts/ssh.service'

import type { Host } from '@entities/host.entity'
import type { Project } from '@entities/project.entity'

export type RepoAccessErrorCode =
  'PERMISSION_DENIED' | 'REPO_NOT_FOUND' | 'GIT_NOT_INSTALLED' | 'NETWORK_OR_HOST_KEY' | 'UNKNOWN'

export type CheckRepoAccessResult =
  | { ok: true; branchFound: boolean; commitSha: string | null }
  | { ok: false; code: RepoAccessErrorCode; message: string }

export const getDeployKeyPaths = (deployPath: string) => {
  const clean = deployPath.replace(/\/+$/, '')
  const keyDir = `${clean}/.shelldeck_key`
  return {
    keyDir,
    privateKeyPath: `${keyDir}/id_ed25519`,
    publicKeyPath: `${keyDir}/id_ed25519.pub`
  }
}

export const buildGitSshEnvPrefix = (deployPath: string): string => {
  const { privateKeyPath } = getDeployKeyPaths(deployPath)
  const qKey = shellQuote(privateKeyPath)
  return `GIT_TERMINAL_PROMPT=0 GIT_SSH_COMMAND="if [ -f ${qKey} ]; then ssh -i ${qKey} -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=accept-new; else ssh -o BatchMode=yes -o StrictHostKeyChecking=accept-new; fi"`
}

export const classifyGitLsRemoteError = (stderr: string): { code: RepoAccessErrorCode; message: string } => {
  const lower = stderr.toLowerCase()
  if (lower.includes('command not found') || lower.includes('git: not found')) {
    return { code: 'GIT_NOT_INSTALLED', message: 'Git chưa được cài đặt trên máy chủ đích' }
  }
  if (lower.includes('permission denied') || lower.includes('publickey') || lower.includes('authentication failed')) {
    return {
      code: 'PERMISSION_DENIED',
      message: 'Từ chối quyền truy cập repository — hãy thêm Deploy Key (public key) vào GitHub Deploy Keys'
    }
  }
  if (lower.includes('repository not found') || lower.includes('does not exist') || lower.includes('not found')) {
    return {
      code: 'REPO_NOT_FOUND',
      message: 'Không tìm thấy repository hoặc Deploy Key chưa được cấp quyền đọc'
    }
  }
  if (
    lower.includes('could not resolve hostname') ||
    lower.includes('connection timed out') ||
    lower.includes('host key')
  ) {
    return {
      code: 'NETWORK_OR_HOST_KEY',
      message: 'Máy chủ đích không thể kết nối mạng tới máy chủ Git'
    }
  }
  return {
    code: 'UNKNOWN',
    message: stderr.trim().split(/\r?\n/)[0]?.slice(0, 200) || 'Không thể kiểm tra repository'
  }
}

class DeployKeyService {
  /**
   * Generates an ed25519 keypair ON THE TARGET HOST (`ssh-keygen -t ed25519`).
   * Only the `.pub` file is ever read — the private key never leaves the target host.
   */
  static async generateOnHost(project: Project, host: Host): Promise<string> {
    if (!host.hostKeyFingerprint) {
      throw new BadRequestError('HOST_KEY_UNVERIFIED: Run a connection test and trust the host key first')
    }

    const { keyDir, privateKeyPath, publicKeyPath } = getDeployKeyPaths(project.deployPath)
    const comment = `shelldeck:${project.name}`.replace(/[^a-zA-Z0-9._:@-]/g, '_')

    const cmd = [
      `umask 077`,
      `mkdir -p -- ${shellQuote(keyDir)}`,
      `rm -f -- ${shellQuote(privateKeyPath)} ${shellQuote(publicKeyPath)}`,
      `ssh-keygen -q -t ed25519 -N '' -C ${shellQuote(comment)} -f ${shellQuote(privateKeyPath)}`,
      `cat -- ${shellQuote(publicKeyPath)}`
    ].join(' && ')

    const client = await SshService.connect(host)
    try {
      const result = await execStream(client, cmd, { timeoutMs: 15_000 })
      if (result.interrupted || result.exitCode !== 0) {
        throw new BadRequestError(
          `Could not generate deploy key on target host: ${result.stderr.trim().slice(0, 200) || 'ssh-keygen failed'}`
        )
      }

      const publicKey =
        result.stdout
          .trim()
          .split(/\r?\n/)
          .find((line) => line.startsWith('ssh-'))
          ?.trim() ?? ''
      if (!publicKey || /PRIVATE KEY/i.test(result.stdout)) {
        throw new BadRequestError('Unexpected ssh-keygen output on target host')
      }

      return publicKey
    } finally {
      client.end()
    }
  }

  static async checkRepoAccess(project: Project, host: Host): Promise<CheckRepoAccessResult> {
    if (!host.hostKeyFingerprint) {
      throw new BadRequestError('HOST_KEY_UNVERIFIED: Run a connection test and trust the host key first')
    }

    const envPrefix = buildGitSshEnvPrefix(project.deployPath)
    const ref = `refs/heads/${project.branch}`
    const cmd = `${envPrefix} git ls-remote --heads -- ${shellQuote(project.repoUrl)} ${shellQuote(ref)}`

    const client = await SshService.connect(host)
    try {
      const result = await execStream(client, cmd, { timeoutMs: 20_000 })
      if (result.interrupted) {
        return { ok: false, code: 'NETWORK_OR_HOST_KEY', message: 'Quá thời gian chờ khi gọi git ls-remote' }
      }
      if (result.exitCode !== 0) {
        return { ok: false, ...classifyGitLsRemoteError(result.stderr || result.stdout) }
      }

      const firstLine = result.stdout.trim().split(/\r?\n/)[0]?.trim() ?? ''
      if (!firstLine) {
        return { ok: true, branchFound: false, commitSha: null }
      }
      const sha = firstLine.split(/\s+/)[0] ?? null
      return { ok: true, branchFound: true, commitSha: sha }
    } finally {
      client.end()
    }
  }
}

export default DeployKeyService
