import crypto from 'node:crypto'

import { BadRequestError, NotFoundError } from '@common/errors'
import { shellQuote } from '@common/utils/shell-quote'
import { execStream } from '@common/utils/ssh-exec-stream'

import { recordAudit } from '@modules/audit/audit.bus'
import HostRepository from '@modules/hosts/host.repository'
import SshService from '@modules/hosts/ssh.service'

import type { Host } from '@entities/host.entity'

import type { IssueCertbotBody, NginxLocation, RenewCertbotBody, SaveNginxConfigBody } from './dto/nginx.dto'
import type { Client } from 'ssh2'

export interface NginxSiteSummary {
  location: NginxLocation
  name: string
  enabled: boolean
}

export interface NginxOverviewResponse {
  installed: boolean
  active: boolean
  certbotInstalled: boolean
  sites: NginxSiteSummary[]
}

export interface NginxApplyResult {
  applied: boolean
  rolledBack: boolean
  testOutput: string
}

export interface CertbotRunResult {
  ok: boolean
  exitCode: number | null
  dryRun: boolean
  output: string
}

export const execWithStdin = (
  client: Client,
  command: string,
  stdinPayload: string,
  timeoutMs = 25_000
): Promise<{ stdout: string; stderr: string; exitCode: number | null }> =>
  new Promise((resolve) => {
    let settled = false
    let stdout = ''
    let stderr = ''
    let exitCode: number | null = null

    const finish = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ stdout, stderr, exitCode })
    }

    const timer = setTimeout(() => {
      streamRef?.close()
    }, timeoutMs)
    timer.unref()

    let streamRef: { close: () => void } | null = null

    client.exec(command, (err, stream) => {
      if (err) {
        stderr = err.message
        finish()
        return
      }
      streamRef = stream
      stream.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8')
      })
      stream.stderr?.on?.('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8')
      })
      stream.on('exit', (code: number | null) => {
        exitCode = code
      })
      stream.on('close', finish)
      stream.end(Buffer.from(stdinPayload, 'utf8'))
    })
  })

export const checkNginxBalancedBraces = (content: string): void => {
  let depth = 0
  for (const ch of content) {
    if (ch === '{') depth++
    else if (ch === '}') depth--
    if (depth < 0) {
      throw new BadRequestError('Nginx configuration has an unmatched closing brace "}"')
    }
  }
  if (depth !== 0) {
    throw new BadRequestError('Nginx configuration has unclosed braces "{ ... }"')
  }
}

export const buildSafeNginxApplyScript = (
  location: NginxLocation,
  name: string,
  enableSite: boolean,
  token: string
): string => {
  const dirPath = `/etc/nginx/${location}`
  const targetPath = `${dirPath}/${name}`
  const enabledLinkPath = `/etc/nginx/sites-enabled/${name}`
  const stageFile = `/tmp/.shelldeck-nginx-${token}.stage`
  const backupFile = `/tmp/.shelldeck-nginx-${token}.bak`

  return [
    'set -u',
    'SUDO=""',
    'if [ "$(id -u)" -ne 0 ]; then SUDO="sudo -n"; fi',
    `STAGE=${shellQuote(stageFile)}`,
    `BACKUP=${shellQuote(backupFile)}`,
    `TARGET=${shellQuote(targetPath)}`,
    `DIR=${shellQuote(dirPath)}`,
    `LINK=${shellQuote(enabledLinkPath)}`,
    'cat > "$STAGE"',
    '$SUDO mkdir -p "$DIR"',
    'HAD_EXISTING=0',
    'HAD_LINK=0',
    'if $SUDO test -f "$TARGET"; then HAD_EXISTING=1; $SUDO cp -p "$TARGET" "$BACKUP"; fi',
    'if $SUDO test -L "$LINK"; then HAD_LINK=1; fi',
    '$SUDO cp "$STAGE" "$TARGET"',
    location === 'sites-available' && enableSite
      ? '$SUDO mkdir -p /etc/nginx/sites-enabled && $SUDO ln -sfn "$TARGET" "$LINK"'
      : ':',
    'TEST_OUT=$($SUDO nginx -t 2>&1)',
    'TEST_RC=$?',
    'if [ "$TEST_RC" -ne 0 ]; then',
    '  if [ "$HAD_EXISTING" -eq 1 ]; then',
    '    $SUDO cp -p "$BACKUP" "$TARGET"',
    '  else',
    '    $SUDO rm -f "$TARGET"',
    '  fi',
    location === 'sites-available' && enableSite ? '  if [ "$HAD_LINK" -eq 0 ]; then $SUDO rm -f "$LINK"; fi' : '  :',
    '  rm -f "$STAGE" "$BACKUP"',
    '  printf "__SHELLDECK_ROLLBACK__\\n%s\\n" "$TEST_OUT"',
    '  exit 42',
    'fi',
    '$SUDO systemctl reload nginx >/dev/null 2>&1 || $SUDO nginx -s reload >/dev/null 2>&1',
    'RELOAD_RC=$?',
    'rm -f "$STAGE" "$BACKUP"',
    'printf "__SHELLDECK_APPLIED__:%s\\n%s\\n" "$RELOAD_RC" "$TEST_OUT"',
    'exit 0'
  ].join('\n')
}

export const buildCertbotIssueCommand = (body: IssueCertbotBody): string => {
  const domainFlags = body.domains.map((d) => `-d ${shellQuote(d)}`).join(' ')
  const modeFlags = body.mode === 'nginx' ? '--nginx' : `certonly --webroot -w ${shellQuote(body.webrootPath)}`
  const dryRunFlag = body.dryRun ? ' --dry-run' : ''

  return [
    'SUDO=""',
    'if [ "$(id -u)" -ne 0 ]; then SUDO="sudo -n"; fi',
    `$SUDO certbot ${modeFlags} --non-interactive --agree-tos -m ${shellQuote(body.email)} ${domainFlags}${dryRunFlag} 2>&1`
  ].join('\n')
}

class NginxService {
  private static async getVerifiedHost(hostId: string, userId: string): Promise<Host> {
    const host = await HostRepository.findByIdAndUserId(hostId, userId)
    if (!host) throw new NotFoundError('Host not found')
    if (!host.hostKeyFingerprint) {
      throw new BadRequestError('SSH host key is not verified yet. Run connection test first.')
    }
    return host
  }

  static async listConfigs(userId: string, hostId: string): Promise<NginxOverviewResponse> {
    const host = await this.getVerifiedHost(hostId, userId)
    const client = await SshService.connect(host)

    try {
      const script = [
        'HAS_NGINX=0; command -v nginx >/dev/null 2>&1 && HAS_NGINX=1',
        'HAS_CERTBOT=0; command -v certbot >/dev/null 2>&1 && HAS_CERTBOT=1',
        'ACTIVE=0; (systemctl is-active --quiet nginx >/dev/null 2>&1 || pgrep -x nginx >/dev/null 2>&1) && ACTIVE=1',
        'printf "META|%s|%s|%s\\n" "$HAS_NGINX" "$ACTIVE" "$HAS_CERTBOT"',
        'if [ -d /etc/nginx/conf.d ]; then',
        '  for f in /etc/nginx/conf.d/*.conf; do [ -e "$f" ] && printf "CONFD|%s\\n" "$(basename "$f")"; done',
        'fi',
        'if [ -d /etc/nginx/sites-available ]; then',
        '  for f in /etc/nginx/sites-available/*; do',
        '    [ -e "$f" ] || continue',
        '    b="$(basename "$f")"',
        '    en=0; [ -e "/etc/nginx/sites-enabled/$b" ] && en=1',
        '    printf "SITES|%s|%s\\n" "$b" "$en"',
        '  done',
        'fi'
      ].join('\n')

      const res = await execStream(client, script, { timeoutMs: 15_000 })
      const lines = res.stdout.split(/\r?\n/).filter(Boolean)

      let installed = false
      let active = false
      let certbotInstalled = false
      const sites: NginxSiteSummary[] = []

      for (const line of lines) {
        const parts = line.split('|')
        if (parts[0] === 'META') {
          installed = parts[1] === '1'
          active = parts[2] === '1'
          certbotInstalled = parts[3] === '1'
        } else if (parts[0] === 'CONFD' && parts[1]) {
          sites.push({ location: 'conf.d', name: parts[1], enabled: true })
        } else if (parts[0] === 'SITES' && parts[1]) {
          sites.push({ location: 'sites-available', name: parts[1], enabled: parts[2] === '1' })
        }
      }

      return { installed, active, certbotInstalled, sites }
    } finally {
      client.removeAllListeners()
      client.on('error', () => {})
      client.end()
    }
  }

  static async readConfig(
    userId: string,
    hostId: string,
    location: NginxLocation,
    name: string
  ): Promise<{ location: NginxLocation; name: string; content: string }> {
    const host = await this.getVerifiedHost(hostId, userId)
    const client = await SshService.connect(host)
    const allowedDir = `/etc/nginx/${location}`
    const targetPath = `${allowedDir}/${name}`

    try {
      const script = [
        'SUDO=""',
        'if [ "$(id -u)" -ne 0 ]; then SUDO="sudo -n"; fi',
        `REAL=$($SUDO readlink -f ${shellQuote(targetPath)} 2>/dev/null || true)`,
        `case "$REAL" in ${allowedDir}/*) ;; *) echo "__NOT_FOUND__"; exit 44 ;; esac`,
        '$SUDO head -c 131072 "$REAL"'
      ].join('\n')

      const res = await execStream(client, script, { timeoutMs: 12_000 })
      if (res.exitCode === 44 || res.stdout.trim() === '__NOT_FOUND__') {
        throw new NotFoundError('Nginx configuration file not found')
      }
      return { location, name, content: res.stdout }
    } finally {
      client.removeAllListeners()
      client.on('error', () => {})
      client.end()
    }
  }

  /**
   * Tests new config with `nginx -t` and automatically restores the previous file if `nginx -t` fails (X03).
   */
  static async applyConfig(
    actor: { id: string; email: string },
    hostId: string,
    location: NginxLocation,
    name: string,
    body: SaveNginxConfigBody,
    ipAddress?: string
  ): Promise<NginxApplyResult> {
    checkNginxBalancedBraces(body.content)

    const host = await this.getVerifiedHost(hostId, actor.id)
    const client = await SshService.connect(host)
    const token = crypto.randomBytes(8).toString('hex')

    try {
      const script = buildSafeNginxApplyScript(location, name, body.enableSite, token)
      const res = await execWithStdin(client, script, body.content, 25_000)
      const combined = `${res.stdout}\n${res.stderr}`.trim()

      if (res.exitCode === 42 || combined.includes('__SHELLDECK_ROLLBACK__')) {
        const cleaned = combined.replace('__SHELLDECK_ROLLBACK__', '').trim()
        return {
          applied: false,
          rolledBack: true,
          testOutput: cleaned || 'nginx -t failed; previous configuration restored automatically.'
        }
      }

      if (res.exitCode !== 0) {
        throw new BadRequestError(combined || 'Failed to apply Nginx configuration (check sudo permissions)')
      }

      const cleaned = combined.replace(/^__SHELLDECK_APPLIED__:\d+\s*/m, '').trim()

      await recordAudit({
        userId: actor.id,
        actorEmail: actor.email,
        action: 'nginx.apply',
        targetType: 'host',
        targetId: host.id,
        targetLabel: `${host.name} (${location}/${name})`,
        metadata: { location, name, enableSite: body.enableSite },
        ipAddress
      })

      return {
        applied: true,
        rolledBack: false,
        testOutput: cleaned || 'nginx: configuration file syntax is ok'
      }
    } finally {
      client.removeAllListeners()
      client.on('error', () => {})
      client.end()
    }
  }

  static async issueCertificate(
    actor: { id: string; email: string },
    hostId: string,
    body: IssueCertbotBody,
    ipAddress?: string
  ): Promise<CertbotRunResult> {
    const host = await this.getVerifiedHost(hostId, actor.id)
    const client = await SshService.connect(host)

    try {
      const cmd = buildCertbotIssueCommand(body)
      const res = await execStream(client, cmd, { timeoutMs: 120_000 })
      const ok = !res.interrupted && res.exitCode === 0

      await recordAudit({
        userId: actor.id,
        actorEmail: actor.email,
        action: 'nginx.certbot_issue',
        targetType: 'host',
        targetId: host.id,
        targetLabel: host.name,
        metadata: { domains: body.domains, mode: body.mode, dryRun: body.dryRun, ok },
        ipAddress
      })

      return {
        ok,
        exitCode: res.exitCode,
        dryRun: body.dryRun,
        output: `${res.stdout}\n${res.stderr}`.trim().slice(0, 16_384)
      }
    } finally {
      client.removeAllListeners()
      client.on('error', () => {})
      client.end()
    }
  }

  static async renewCertificates(
    actor: { id: string; email: string },
    hostId: string,
    body: RenewCertbotBody,
    ipAddress?: string
  ): Promise<CertbotRunResult> {
    const host = await this.getVerifiedHost(hostId, actor.id)
    const client = await SshService.connect(host)

    try {
      const dryRunFlag = body.dryRun ? ' --dry-run' : ''
      const cmd = [
        'SUDO=""',
        'if [ "$(id -u)" -ne 0 ]; then SUDO="sudo -n"; fi',
        `$SUDO certbot renew --non-interactive${dryRunFlag} 2>&1`
      ].join('\n')

      const res = await execStream(client, cmd, { timeoutMs: 120_000 })
      const ok = !res.interrupted && res.exitCode === 0

      await recordAudit({
        userId: actor.id,
        actorEmail: actor.email,
        action: 'nginx.certbot_renew',
        targetType: 'host',
        targetId: host.id,
        targetLabel: host.name,
        metadata: { dryRun: body.dryRun, ok },
        ipAddress
      })

      return {
        ok,
        exitCode: res.exitCode,
        dryRun: body.dryRun,
        output: `${res.stdout}\n${res.stderr}`.trim().slice(0, 16_384)
      }
    } finally {
      client.removeAllListeners()
      client.on('error', () => {})
      client.end()
    }
  }
}

export default NginxService
