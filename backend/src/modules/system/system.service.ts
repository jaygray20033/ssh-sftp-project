import { BadRequestError } from '@common/errors'
import { shellQuote } from '@common/utils/shell-quote'
import { execStream } from '@common/utils/ssh-exec-stream'

import HostService from '@modules/hosts/host.service'
import SshService from '@modules/hosts/ssh.service'

import type { Host } from '@entities/host.entity'

import { isValidUnitName } from './dto'
import {
  ContainerInfo,
  ListeningPortInfo,
  parseContainers,
  parseListeningPorts,
  parseProcesses,
  parseServiceStatus,
  parseSnapshot,
  ProcessInfo,
  ServiceStatusInfo,
  SystemSnapshot
} from './system.parser'

const SYSTEM_EXEC_TIMEOUT_MS = 10_000

// Fixed read-only commands only — no user-supplied shell text is ever interpolated.
export const PROCESSES_CMD =
  '(ps -eo pid,user,pcpu,pmem,comm --sort=-pcpu 2>/dev/null || ps -eo pid,user,comm 2>/dev/null) | head -n 31'

export const PORTS_CMD = 'ss -ltn 2>/dev/null || netstat -ltn 2>/dev/null || true'

export const CONTAINERS_CMD =
  'if command -v docker >/dev/null 2>&1; then docker ps --no-trunc --format "{{.ID}}\t{{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}" 2>/dev/null || echo __DOCKER_ERR__; else echo __NO_DOCKER__; fi'

export const SNAPSHOT_CMD = [
  'echo ===PS===;',
  `${PROCESSES_CMD};`,
  'echo ===SS===;',
  `${PORTS_CMD};`,
  'echo ===DOCKER===;',
  CONTAINERS_CMD
].join(' ')

export const buildServiceStatusCommand = (unit: string): string => {
  if (!isValidUnitName(unit)) {
    throw new BadRequestError('Invalid systemd unit name')
  }
  const quoted = shellQuote(unit)
  return `if command -v systemctl >/dev/null 2>&1; then systemctl is-active -- ${quoted} 2>/dev/null || true; else echo __NO_SYSTEMCTL__; fi`
}

class SystemService {
  private static async getTrustedHost(hostId: string, userId: string): Promise<Host> {
    const host = await HostService.getOwnedHost(hostId, userId)
    if (!host.hostKeyFingerprint) {
      throw new BadRequestError('HOST_KEY_UNVERIFIED: Run a connection test and trust the host key first')
    }
    return host
  }

  private static async runFixed(hostId: string, userId: string, command: string): Promise<string> {
    const host = await this.getTrustedHost(hostId, userId)
    const client = await SshService.connect(host)
    try {
      const result = await execStream(client, command, { timeoutMs: SYSTEM_EXEC_TIMEOUT_MS })
      if (result.interrupted) {
        throw new BadRequestError('Command timed out while reading system state')
      }
      return result.stdout
    } finally {
      client.end()
    }
  }

  static async getSnapshot(hostId: string, userId: string): Promise<SystemSnapshot> {
    const stdout = await this.runFixed(hostId, userId, SNAPSHOT_CMD)
    return {
      collectedAt: new Date().toISOString(),
      ...parseSnapshot(stdout)
    }
  }

  static async getProcesses(hostId: string, userId: string): Promise<ProcessInfo[]> {
    const stdout = await this.runFixed(hostId, userId, PROCESSES_CMD)
    return parseProcesses(stdout)
  }

  static async getListeningPorts(hostId: string, userId: string): Promise<ListeningPortInfo[]> {
    const stdout = await this.runFixed(hostId, userId, PORTS_CMD)
    return parseListeningPorts(stdout)
  }

  static async getContainers(
    hostId: string,
    userId: string
  ): Promise<{ available: boolean; containers: ContainerInfo[] }> {
    const stdout = await this.runFixed(hostId, userId, CONTAINERS_CMD)
    return parseContainers(stdout)
  }

  static async getServiceStatus(hostId: string, userId: string, unit: string): Promise<ServiceStatusInfo> {
    const command = buildServiceStatusCommand(unit)
    const stdout = await this.runFixed(hostId, userId, command)
    return parseServiceStatus(unit, stdout)
  }
}

export default SystemService
