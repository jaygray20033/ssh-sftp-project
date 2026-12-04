import { NotFoundError } from '@common/errors'
import { assertSafeHttpUrl } from '@common/utils/safe-http'

import AlertEvaluatorService from '@modules/alerts/alert.evaluator'

import type { HttpMonitor } from '@entities/http-monitor.entity'

import { CreateHttpMonitorBody, UpdateHttpMonitorBody } from './dto'
import HttpMonitorChecker, { HttpRequestFn } from './http-monitor.checker'
import { HttpMonitorResponse, toHttpMonitorResponse } from './http-monitor.mapper'
import HttpMonitorRepository from './http-monitor.repository'

class HttpMonitorService {
  static async getMonitors(userId: string): Promise<HttpMonitorResponse[]> {
    const monitors = await HttpMonitorRepository.findAllByUserId(userId)
    return monitors.map((m) => toHttpMonitorResponse(m))
  }

  static async getMonitorById(id: string, userId: string): Promise<HttpMonitorResponse> {
    return toHttpMonitorResponse(await this.getOwnedMonitor(id, userId))
  }

  static async createMonitor(dto: CreateHttpMonitorBody, userId: string): Promise<HttpMonitorResponse> {
    const parsedUrl = await assertSafeHttpUrl(dto.url)
    const monitor = await HttpMonitorRepository.create({
      name: dto.name?.trim() || parsedUrl.hostname,
      url: dto.url,
      intervalSec: dto.intervalSec,
      expectedStatus: dto.expectedStatus,
      timeoutMs: dto.timeoutMs,
      slowThresholdMs: dto.slowThresholdMs,
      enabled: dto.enabled,
      lastStatus: 'unknown',
      userId
    })
    return toHttpMonitorResponse(monitor)
  }

  static async updateMonitor(id: string, userId: string, dto: UpdateHttpMonitorBody): Promise<HttpMonitorResponse> {
    await this.getOwnedMonitor(id, userId)
    if (dto.url !== undefined) {
      await assertSafeHttpUrl(dto.url)
    }

    const data: Partial<HttpMonitor> = {}
    if (dto.name !== undefined) data.name = dto.name
    if (dto.url !== undefined) data.url = dto.url
    if (dto.intervalSec !== undefined) data.intervalSec = dto.intervalSec
    if (dto.expectedStatus !== undefined) data.expectedStatus = dto.expectedStatus
    if (dto.timeoutMs !== undefined) data.timeoutMs = dto.timeoutMs
    if (dto.slowThresholdMs !== undefined) data.slowThresholdMs = dto.slowThresholdMs
    if (dto.enabled !== undefined) data.enabled = dto.enabled

    if (Object.keys(data).length > 0) {
      await HttpMonitorRepository.update(id, userId, data)
    }
    return this.getMonitorById(id, userId)
  }

  static async deleteMonitor(id: string, userId: string): Promise<void> {
    await this.getOwnedMonitor(id, userId)
    AlertEvaluatorService.clearTargetPrefix(`http:${id}:`)
    await HttpMonitorRepository.delete(id, userId)
  }

  static async checkNow(id: string, userId: string, httpRequest?: HttpRequestFn): Promise<HttpMonitorResponse> {
    const monitor = await this.getOwnedMonitor(id, userId)
    const checked = await HttpMonitorChecker.checkMonitor(monitor, httpRequest)
    return toHttpMonitorResponse(checked)
  }

  static async getOwnedMonitor(id: string, userId: string): Promise<HttpMonitor> {
    const monitor = await HttpMonitorRepository.findByIdAndUserId(id, userId)
    if (!monitor) throw new NotFoundError('HTTP monitor not found')
    return monitor
  }
}

export default HttpMonitorService
