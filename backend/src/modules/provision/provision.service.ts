import { BadRequestError, NotFoundError } from '@common/errors'
import { execStream } from '@common/utils/ssh-exec-stream'

import { recordAudit } from '@modules/audit/audit.bus'
import HostRepository from '@modules/hosts/host.repository'
import SshService from '@modules/hosts/ssh.service'

import type { Host } from '@entities/host.entity'

import type { RunProvisionBody } from './dto/provision.dto'

export type PackageFamily = 'apt' | 'apk' | 'dnf' | 'unknown'

export interface ProvisionPreflightReport {
  ready: boolean
  osId: string
  osPrettyName: string
  packageFamily: PackageFamily
  hasRootOrSudo: boolean
  diskFreeMb: number
  sshPort: number
  installed: {
    docker: boolean
    dockerCompose: boolean
    nginx: boolean
    ufw: boolean
    certbot: boolean
  }
  warnings: string[]
}

export interface PlannedProvisionStep {
  id: string
  title: string
  command: string
  timeoutMs: number
  alreadySatisfied: boolean
}

export type ProvisionStepStatus = 'success' | 'skipped' | 'failed' | 'dry_run'

export interface ProvisionStepResult {
  id: string
  title: string
  status: ProvisionStepStatus
  exitCode: number | null
  durationMs: number
  commandPreview: string
  output: string
}

export interface ProvisionRunResponse {
  dryRun: boolean
  ok: boolean
  preflight: ProvisionPreflightReport
  steps: ProvisionStepResult[]
}

export const parsePreflightStdout = (stdout: string, sshPort: number): ProvisionPreflightReport => {
  const map = new Map<string, string>()
  for (const line of stdout.split(/\r?\n/)) {
    const idx = line.indexOf('=')
    if (idx > 0) {
      map.set(line.slice(0, idx).trim(), line.slice(idx + 1).trim())
    }
  }

  const osId = (map.get('OS_ID') || 'unknown').replace(/^"+|"+$/g, '').toLowerCase()
  const osPrettyName = (map.get('OS_PRETTY') || osId).replace(/^"+|"+$/g, '')
  const pkgRaw = map.get('PKG_FAMILY') || 'unknown'
  const packageFamily: PackageFamily = pkgRaw === 'apt' || pkgRaw === 'apk' || pkgRaw === 'dnf' ? pkgRaw : 'unknown'
  const hasRootOrSudo = map.get('HAS_PRIV') === '1'
  const diskFreeMb = Number(map.get('DISK_FREE_MB') ?? '0') || 0

  const installed = {
    docker: map.get('HAS_DOCKER') === '1',
    dockerCompose: map.get('HAS_COMPOSE') === '1',
    nginx: map.get('HAS_NGINX') === '1',
    ufw: map.get('HAS_UFW') === '1',
    certbot: map.get('HAS_CERTBOT') === '1'
  }

  const warnings: string[] = []
  if (!hasRootOrSudo) {
    warnings.push('Tài khoản SSH hiện tại không phải root và chưa bật passwordless sudo (sudo -n).')
  }
  if (packageFamily === 'unknown') {
    warnings.push(
      `Hệ điều hành "${osPrettyName}" chưa hỗ trợ tự động cài gói (chỉ hỗ trợ apt/Ubuntu/Debian, apk/Alpine, dnf/RHEL).`
    )
  }
  if (diskFreeMb > 0 && diskFreeMb < 1024) {
    warnings.push(`Dung lượng trống ổ / thấp (${diskFreeMb} MB) — khuyến nghị tối thiểu 1024 MB trước khi cài Docker.`)
  }

  const ready = hasRootOrSudo && packageFamily !== 'unknown' && (diskFreeMb === 0 || diskFreeMb >= 512)

  return {
    ready,
    osId,
    osPrettyName,
    packageFamily,
    hasRootOrSudo,
    diskFreeMb,
    sshPort,
    installed,
    warnings
  }
}

export const buildProvisionPlan = (
  preflight: ProvisionPreflightReport,
  body: RunProvisionBody
): PlannedProvisionStep[] => {
  const steps: PlannedProvisionStep[] = []
  const sudoPrefix = 'SUDO=""; if [ "$(id -u)" -ne 0 ]; then SUDO="sudo -n"; fi'
  const pkg = preflight.packageFamily

  if (body.installBaseTools) {
    const cmd =
      pkg === 'apt'
        ? `${sudoPrefix}\nexport DEBIAN_FRONTEND=noninteractive\n$SUDO apt-get update -y && $SUDO apt-get install -y curl git ca-certificates gnupg`
        : pkg === 'apk'
          ? `${sudoPrefix}\n$SUDO apk update && $SUDO apk add --no-cache curl git ca-certificates`
          : `${sudoPrefix}\n$SUDO dnf install -y curl git ca-certificates`

    steps.push({
      id: 'base_tools',
      title: 'Cập nhật kho gói & cài công cụ nền tảng (curl, git, ca-certificates)',
      command: cmd,
      timeoutMs: 120_000,
      alreadySatisfied: false
    })
  }

  if (body.installDocker) {
    const already = preflight.installed.docker && preflight.installed.dockerCompose
    const cmd =
      pkg === 'apt'
        ? `${sudoPrefix}\nexport DEBIAN_FRONTEND=noninteractive\n$SUDO apt-get install -y docker.io docker-compose-v2 || curl -fsSL https://get.docker.com | $SUDO sh\n$SUDO systemctl enable --now docker || true`
        : pkg === 'apk'
          ? `${sudoPrefix}\n$SUDO apk add --no-cache docker docker-cli-compose\n$SUDO rc-update add docker default || true`
          : `${sudoPrefix}\n$SUDO dnf install -y docker docker-compose-plugin || curl -fsSL https://get.docker.com | $SUDO sh\n$SUDO systemctl enable --now docker || true`

    steps.push({
      id: 'docker',
      title: 'Cài đặt Docker Engine & Docker Compose',
      command: cmd,
      timeoutMs: 240_000,
      alreadySatisfied: already
    })
  }

  if (body.installNginx) {
    const already = preflight.installed.nginx && preflight.installed.certbot
    const cmd =
      pkg === 'apt'
        ? `${sudoPrefix}\nexport DEBIAN_FRONTEND=noninteractive\n$SUDO apt-get install -y nginx certbot python3-certbot-nginx\n$SUDO systemctl enable --now nginx || true`
        : pkg === 'apk'
          ? `${sudoPrefix}\n$SUDO apk add --no-cache nginx certbot certbot-nginx`
          : `${sudoPrefix}\n$SUDO dnf install -y nginx certbot python3-certbot-nginx\n$SUDO systemctl enable --now nginx || true`

    steps.push({
      id: 'nginx',
      title: "Cài đặt Nginx & Certbot (Let's Encrypt)",
      command: cmd,
      timeoutMs: 180_000,
      alreadySatisfied: already
    })
  }

  if (body.configureFirewall) {
    const safeSshPort = Number.isInteger(preflight.sshPort) && preflight.sshPort > 0 ? preflight.sshPort : 22
    const installUfw =
      pkg === 'apt'
        ? 'command -v ufw >/dev/null 2>&1 || (export DEBIAN_FRONTEND=noninteractive && $SUDO apt-get install -y ufw)'
        : pkg === 'apk'
          ? 'command -v ufw >/dev/null 2>&1 || $SUDO apk add --no-cache ufw'
          : 'command -v ufw >/dev/null 2>&1 || $SUDO dnf install -y ufw'

    // Always allow the active SSH port AND 22/tcp BEFORE enabling UFW so SSH is never locked out.
    const cmd = [
      sudoPrefix,
      installUfw,
      '$SUDO ufw default deny incoming',
      '$SUDO ufw default allow outgoing',
      `$SUDO ufw allow ${safeSshPort}/tcp`,
      safeSshPort !== 22 ? '$SUDO ufw allow 22/tcp' : ':',
      '$SUDO ufw allow 80/tcp',
      '$SUDO ufw allow 443/tcp',
      '$SUDO ufw --force enable',
      '$SUDO ufw status verbose'
    ].join('\n')

    steps.push({
      id: 'firewall',
      title: `Cấu hình tường lửa UFW (mở cổng SSH ${safeSshPort}, HTTP 80, HTTPS 443)`,
      command: cmd,
      timeoutMs: 90_000,
      alreadySatisfied: false
    })
  }

  return steps
}

const PREFLIGHT_PROBE_SCRIPT = [
  'OS_ID="unknown"',
  'OS_PRETTY="Linux"',
  'if [ -f /etc/os-release ]; then',
  '  . /etc/os-release',
  '  OS_ID="${ID:-unknown}"',
  '  OS_PRETTY="${PRETTY_NAME:-Linux}"',
  'fi',
  'PKG_FAMILY="unknown"',
  'if command -v apt-get >/dev/null 2>&1; then PKG_FAMILY="apt"',
  'elif command -v apk >/dev/null 2>&1; then PKG_FAMILY="apk"',
  'elif command -v dnf >/dev/null 2>&1; then PKG_FAMILY="dnf"',
  'fi',
  'HAS_PRIV=0',
  'if [ "$(id -u)" -eq 0 ] || sudo -n true >/dev/null 2>&1; then HAS_PRIV=1; fi',
  'DISK_FREE_MB="$(df -Pm / 2>/dev/null | awk \'NR==2 {print $4}\')"',
  'HAS_DOCKER=0; command -v docker >/dev/null 2>&1 && HAS_DOCKER=1',
  'HAS_COMPOSE=0; (docker compose version >/dev/null 2>&1 || command -v docker-compose >/dev/null 2>&1) && HAS_COMPOSE=1',
  'HAS_NGINX=0; command -v nginx >/dev/null 2>&1 && HAS_NGINX=1',
  'HAS_UFW=0; command -v ufw >/dev/null 2>&1 && HAS_UFW=1',
  'HAS_CERTBOT=0; command -v certbot >/dev/null 2>&1 && HAS_CERTBOT=1',
  'printf "OS_ID=%s\\nOS_PRETTY=%s\\nPKG_FAMILY=%s\\nHAS_PRIV=%s\\nDISK_FREE_MB=%s\\nHAS_DOCKER=%s\\nHAS_COMPOSE=%s\\nHAS_NGINX=%s\\nHAS_UFW=%s\\nHAS_CERTBOT=%s\\n" "$OS_ID" "$OS_PRETTY" "$PKG_FAMILY" "$HAS_PRIV" "${DISK_FREE_MB:-0}" "$HAS_DOCKER" "$HAS_COMPOSE" "$HAS_NGINX" "$HAS_UFW" "$HAS_CERTBOT"'
].join('\n')

class ProvisionService {
  private static async getVerifiedHost(hostId: string, userId: string): Promise<Host> {
    const host = await HostRepository.findByIdAndUserId(hostId, userId)
    if (!host) throw new NotFoundError('Host not found')
    if (!host.hostKeyFingerprint) {
      throw new BadRequestError('SSH host key is not verified yet. Run connection test first.')
    }
    return host
  }

  static async preflight(userId: string, hostId: string): Promise<ProvisionPreflightReport> {
    const host = await this.getVerifiedHost(hostId, userId)
    const client = await SshService.connect(host)
    try {
      const res = await execStream(client, PREFLIGHT_PROBE_SCRIPT, { timeoutMs: 15_000 })
      return parsePreflightStdout(res.stdout, host.port)
    } finally {
      client.removeAllListeners()
      client.on('error', () => {})
      client.end()
    }
  }

  static async run(
    actor: { id: string; email: string },
    hostId: string,
    body: RunProvisionBody,
    ipAddress?: string
  ): Promise<ProvisionRunResponse> {
    if (!body.dryRun && !body.confirmed) {
      throw new BadRequestError('Explicit confirmation is required before running live server provisioning')
    }

    const host = await this.getVerifiedHost(hostId, actor.id)
    const client = await SshService.connect(host)

    try {
      const probeRes = await execStream(client, PREFLIGHT_PROBE_SCRIPT, { timeoutMs: 15_000 })
      const preflight = parsePreflightStdout(probeRes.stdout, host.port)
      const planned = buildProvisionPlan(preflight, body)

      if (planned.length === 0) {
        throw new BadRequestError('Select at least one provisioning component')
      }

      if (body.dryRun) {
        const drySteps: ProvisionStepResult[] = planned.map((step) => ({
          id: step.id,
          title: step.title,
          status: step.alreadySatisfied ? 'skipped' : 'dry_run',
          exitCode: 0,
          durationMs: 0,
          commandPreview: step.command,
          output: step.alreadySatisfied
            ? '[Dry-run] Thành phần đã có sẵn trên server — bước này sẽ được bỏ qua.'
            : `[Dry-run] Sẽ thực thi:\n${step.command}`
        }))

        return {
          dryRun: true,
          ok: true,
          preflight,
          steps: drySteps
        }
      }

      if (!preflight.ready) {
        throw new BadRequestError(
          `Pre-flight check failed: ${preflight.warnings.join(' ') || 'Host does not meet provisioning prerequisites'}`
        )
      }

      const stepResults: ProvisionStepResult[] = []
      let allOk = true

      for (const step of planned) {
        if (step.alreadySatisfied) {
          stepResults.push({
            id: step.id,
            title: step.title,
            status: 'skipped',
            exitCode: 0,
            durationMs: 0,
            commandPreview: step.command,
            output: 'Thành phần đã được cài đặt sẵn trên máy chủ — bỏ qua.'
          })
          continue
        }

        const startedAt = Date.now()
        const execRes = await execStream(client, `${step.command} 2>&1`, { timeoutMs: step.timeoutMs })
        const durationMs = Date.now() - startedAt
        const stepOk = !execRes.interrupted && execRes.exitCode === 0

        stepResults.push({
          id: step.id,
          title: step.title,
          status: stepOk ? 'success' : 'failed',
          exitCode: execRes.exitCode,
          durationMs,
          commandPreview: step.command,
          output: `${execRes.stdout}\n${execRes.stderr}`.trim().slice(-12_288)
        })

        if (!stepOk) {
          allOk = false
          break
        }
      }

      await recordAudit({
        userId: actor.id,
        actorEmail: actor.email,
        action: 'server.provision',
        targetType: 'host',
        targetId: host.id,
        targetLabel: host.name,
        metadata: {
          dryRun: false,
          ok: allOk,
          steps: stepResults.map((s) => ({ id: s.id, status: s.status }))
        },
        ipAddress
      })

      return {
        dryRun: false,
        ok: allOk,
        preflight,
        steps: stepResults
      }
    } finally {
      client.removeAllListeners()
      client.on('error', () => {})
      client.end()
    }
  }
}

export default ProvisionService
