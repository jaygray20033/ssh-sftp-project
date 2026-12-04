import logger from '@common/config/logger'
import { safeHttpRequest, SafeHttpRequestOptions, SafeHttpResponse } from '@common/utils/safe-http'

import AlertEventRepository from '@modules/alerts/alert-event.repository'
import AlertEvaluatorService from '@modules/alerts/alert.evaluator'

import type { HttpMonitor, HttpMonitorStatus } from '@entities/http-monitor.entity'

import { SSL_WARNING_DAYS } from './dto'
import { computeSslDaysRemaining } from './http-monitor.mapper'
import HttpMonitorRepository from './http-monitor.repository'

const TICK_INTERVAL_MS = 15_000
const MAX_CONCURRENT_CHECKS = 5
const DEFAULT_HTTP_ALERT_COOLDOWN_SEC = 300

export type HttpRequestFn = (options: SafeHttpRequestOptions) => Promise<SafeHttpResponse>

class HttpMonitorChecker {
  static async checkMonitor(
    monitor: HttpMonitor,
    httpRequest: HttpRequestFn = safeHttpRequest,
    now = new Date()
  ): Promise<HttpMonitor> {
    let lastStatus: HttpMonitorStatus
    let statusCode: number | null = null
    let responseMs: number | null = null
    let sslExpiresAt: Date | null = monitor.sslExpiresAt
    let lastError: string | null = null

    try {
      const result = await httpRequest({
        url: monitor.url,
        method: 'GET',
        timeoutMs: monitor.timeoutMs
      })
      statusCode = result.statusCode
      responseMs = result.responseMs
      sslExpiresAt = result.sslExpiresAt
      if (result.statusCode === monitor.expectedStatus) {
        lastStatus = 'up'
      } else {
        lastStatus = 'down'
        lastError = `Expected HTTP ${monitor.expectedStatus}, got ${result.statusCode}`
      }
    } catch (err) {
      lastStatus = 'down'
      lastError = (err instanceof Error ? err.message : String(err)).slice(0, 500)
    }

    const patch: Partial<HttpMonitor> = {
      lastStatus,
      statusCode,
      responseMs,
      sslExpiresAt,
      lastError,
      lastCheckedAt: now
    }

    await HttpMonitorRepository.updateCheckResult(monitor.id, patch)
    const updated: HttpMonitor = { ...monitor, ...patch } as HttpMonitor

    await this.evaluateMonitorAlerts(updated, now)
    return updated
  }

  private static async evaluateMonitorAlerts(monitor: HttpMonitor, now: Date): Promise<void> {
    const label = `${monitor.name} (${monitor.url})`.slice(0, 255)

    // 1. Down alert
    await AlertEvaluatorService.processCheck({
      key: `http:${monitor.id}:http_down`,
      userId: monitor.userId,
      ruleId: null,
      hostId: null,
      httpMonitorId: monitor.id,
      hostLabel: label,
      metric: 'http_down',
      threshold: monitor.expectedStatus,
      forSeconds: 0,
      cooldownSec: DEFAULT_HTTP_ALERT_COOLDOWN_SEC,
      breached: monitor.lastStatus === 'down',
      value: monitor.statusCode ?? 0,
      now,
      findExistingOpen: () => AlertEventRepository.findOpenForHttpMonitor(monitor.id, 'http_down')
    })

    // 2. Slow response alert (only evaluated when reachable)
    if (monitor.lastStatus === 'up' && monitor.responseMs !== null) {
      await AlertEvaluatorService.processCheck({
        key: `http:${monitor.id}:http_slow`,
        userId: monitor.userId,
        ruleId: null,
        hostId: null,
        httpMonitorId: monitor.id,
        hostLabel: label,
        metric: 'http_slow',
        threshold: monitor.slowThresholdMs,
        forSeconds: 0,
        cooldownSec: DEFAULT_HTTP_ALERT_COOLDOWN_SEC,
        breached: monitor.responseMs > monitor.slowThresholdMs,
        value: monitor.responseMs,
        now,
        findExistingOpen: () => AlertEventRepository.findOpenForHttpMonitor(monitor.id, 'http_slow')
      })
    }

    // 3. SSL certificate expiring in < 14 days
    if (monitor.sslExpiresAt) {
      const daysLeft = computeSslDaysRemaining(monitor.sslExpiresAt, now) ?? 0
      await AlertEvaluatorService.processCheck({
        key: `http:${monitor.id}:ssl_expiry`,
        userId: monitor.userId,
        ruleId: null,
        hostId: null,
        httpMonitorId: monitor.id,
        hostLabel: label,
        metric: 'ssl_expiry',
        threshold: SSL_WARNING_DAYS,
        forSeconds: 0,
        cooldownSec: 86_400,
        breached: daysLeft < SSL_WARNING_DAYS,
        value: daysLeft,
        now,
        findExistingOpen: () => AlertEventRepository.findOpenForHttpMonitor(monitor.id, 'ssl_expiry')
      })
    }
  }

  static async checkDue(): Promise<void> {
    const monitors = await HttpMonitorRepository.findAllEnabled()
    const now = Date.now()
    const due = monitors.filter((m) => {
      if (!m.lastCheckedAt) return true
      return now - m.lastCheckedAt.getTime() >= m.intervalSec * 1000
    })
    if (due.length === 0) return

    const queue = [...due]
    const workers = Array.from({ length: Math.min(MAX_CONCURRENT_CHECKS, queue.length) }, async () => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        try {
          await this.checkMonitor(item)
        } catch (err) {
          logger.warn({ monitorId: item.id, err }, 'HTTP monitor check failed')
        }
      }
    })
    await Promise.allSettled(workers)
  }

  static startJob(): () => void {
    const run = () => {
      void this.checkDue().catch((err) => logger.error(err, 'HTTP monitor job cycle failed'))
    }
    const timer = setInterval(run, TICK_INTERVAL_MS)
    timer.unref()
    const first = setTimeout(run, 8_000)
    first.unref()
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }
}

export default HttpMonitorChecker
