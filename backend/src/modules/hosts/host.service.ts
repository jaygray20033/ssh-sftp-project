import { AuthType } from '@common/constants/host.constant'
import { BadRequestError, ConflictError, NotFoundError } from '@common/errors'
import { CryptoService } from '@common/services'
import { Paginated } from '@common/types'
import { assertHostAllowed } from '@common/utils/network-guard'

import { Host } from '@entities/host.entity'

import { CreateHostBody, ListHostsQuery, TrustHostKeyBody, UpdateHostBody } from './dto'
import { HostResponse, toHostResponse } from './host.mapper'
import HostRepository from './host.repository'
import SshService, { TestHostResult } from './ssh.service'

class HostService {
  static async getHosts(userId: string, query: ListHostsQuery): Promise<Paginated<HostResponse>> {
    const [hosts, total_count] = await HostRepository.findAllByUserId(userId, query)
    return { entries: hosts.map(toHostResponse), limit: query.limit, offset: query.offset, total_count }
  }

  static async getHostById(id: string, userId: string): Promise<HostResponse> {
    return toHostResponse(await this.getOwnedHost(id, userId))
  }

  static async createHost(dto: CreateHostBody, userId: string): Promise<HostResponse> {
    await assertHostAllowed(dto.hostname)
    await this.assertNameAvailable(userId, dto.name)

    const host = await HostRepository.create({
      name: dto.name,
      hostname: dto.hostname,
      port: dto.port,
      username: dto.username,
      authType: dto.authType,
      tags: dto.tags,
      encryptedSecret: CryptoService.encrypt(dto.secret),
      encryptedPassphrase:
        dto.authType === AuthType.PRIVATE_KEY && dto.passphrase ? CryptoService.encrypt(dto.passphrase) : null,
      userId
    })
    return toHostResponse(host)
  }

  static async updateHost(id: string, userId: string, dto: UpdateHostBody): Promise<HostResponse> {
    const current = await this.getOwnedHost(id, userId)
    if (dto.hostname !== undefined && dto.hostname !== current.hostname) {
      await assertHostAllowed(dto.hostname)
    }
    if (dto.name && dto.name !== current.name) await this.assertNameAvailable(userId, dto.name)

    const data: Partial<Host> = {}
    if (dto.name !== undefined) data.name = dto.name
    if (dto.hostname !== undefined) data.hostname = dto.hostname
    if (dto.port !== undefined) data.port = dto.port
    if (dto.username !== undefined) data.username = dto.username
    if (dto.authType !== undefined) data.authType = dto.authType
    if (dto.tags !== undefined) data.tags = dto.tags
    if (dto.secret !== undefined) data.encryptedSecret = CryptoService.encrypt(dto.secret)
    if (dto.passphrase !== undefined) {
      data.encryptedPassphrase = dto.passphrase ? CryptoService.encrypt(dto.passphrase) : null
    }
    // A passphrase only makes sense for private keys.
    if ((dto.authType ?? current.authType) === AuthType.PASSWORD) data.encryptedPassphrase = null

    // The server identity changed: the stored host key fingerprint must be trusted again.
    const addressChanged =
      (dto.hostname !== undefined && dto.hostname !== current.hostname) ||
      (dto.port !== undefined && dto.port !== current.port)
    if (addressChanged) data.hostKeyFingerprint = null

    if (Object.keys(data).length > 0) await HostRepository.update(id, userId, data)
    return this.getHostById(id, userId)
  }

  static async deleteHost(id: string, userId: string) {
    await this.getOwnedHost(id, userId)
    await HostRepository.delete(id, userId)
  }

  static async testHost(id: string, userId: string): Promise<TestHostResult> {
    const host = await this.getOwnedHost(id, userId)
    const result = await SshService.testConnection(host)
    if (result.ok) {
      await HostRepository.update(id, userId, { lastConnectedAt: new Date() })
    }
    return result
  }

  static async trustHostKey(id: string, userId: string, dto: TrustHostKeyBody): Promise<HostResponse> {
    const host = await this.getOwnedHost(id, userId)
    const seen = SshService.getSeenFingerprint(userId, id)

    if (seen && seen !== dto.fingerprint) {
      throw new BadRequestError('Fingerprint does not match the most recently observed host key')
    }
    if (!seen && host.hostKeyFingerprint !== dto.fingerprint) {
      throw new BadRequestError('Please test the host connection first before trusting its host key')
    }

    await HostRepository.update(id, userId, { hostKeyFingerprint: dto.fingerprint })
    return this.getHostById(id, userId)
  }

  static async touchLastConnected(id: string, userId: string) {
    await HostRepository.update(id, userId, { lastConnectedAt: new Date() })
  }

  // Used by SSH/SFTP modules: returns the entity (with encrypted columns) only for the owner.
  static async getOwnedHost(id: string, userId: string): Promise<Host> {
    const host = await HostRepository.findByIdAndUserId(id, userId)
    if (!host) throw new NotFoundError('Host not found')
    return host
  }

  private static async assertNameAvailable(userId: string, name: string) {
    const existing = await HostRepository.findByUserIdAndName(userId, name)
    if (existing) throw new ConflictError('A host with this name already exists')
  }
}

export default HostService
