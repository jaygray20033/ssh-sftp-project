import dns from 'node:dns/promises'
import net from 'node:net'

import env from '@common/config/env'
import { BadRequestError, ForbiddenError } from '@common/errors'

export interface ResolvedHost {
  address: string
  family: 4 | 6
}

export interface NetworkGuardOptions {
  allowPrivateHosts?: boolean
  allowedHosts?: string[]
  lookupFn?: (hostname: string) => Promise<Array<{ address: string; family: number }>>
}

function parseIpv4Octets(ip: string): number[] | null {
  const parts = ip.split('.')
  if (parts.length !== 4) return null
  const nums = parts.map((p) => (p !== '' && /^\d+$/.test(p) ? Number(p) : NaN))
  if (nums.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return null
  return nums
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const octets = parseIpv4Octets(ip)
  if (!octets) return true
  const [a, b, c] = octets

  // 0.0.0.0/8 (unspecified / "this" network)
  if (a === 0) return true
  // 10.0.0.0/8 (RFC 1918 private)
  if (a === 10) return true
  // 100.64.0.0/10 (Carrier-grade NAT, RFC 6598)
  if (a === 100 && b >= 64 && b <= 127) return true
  // 127.0.0.0/8 (Loopback)
  if (a === 127) return true
  // 169.254.0.0/16 (Link-local / Cloud metadata 169.254.169.254)
  if (a === 169 && b === 254) return true
  // 172.16.0.0/12 (RFC 1918 private)
  if (a === 172 && b >= 16 && b <= 31) return true
  // 192.0.0.0/24, 192.0.2.0/24 (IETF protocol assignments / TEST-NET-1)
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true
  // 192.168.0.0/16 (RFC 1918 private)
  if (a === 192 && b === 168) return true
  // 198.18.0.0/15 (Benchmarking)
  if (a === 198 && (b === 18 || b === 19)) return true
  // 198.51.100.0/24 (TEST-NET-2), 203.0.113.0/24 (TEST-NET-3)
  if (a === 198 && b === 51 && c === 100) return true
  if (a === 203 && b === 0 && c === 113) return true
  // 224.0.0.0/4 (Multicast) & 240.0.0.0/4 (Reserved / Broadcast)
  if (a >= 224) return true

  return false
}

function expandIpv6(ip: string): number[] | null {
  const zoneIdx = ip.indexOf('%')
  const clean = (zoneIdx !== -1 ? ip.slice(0, zoneIdx) : ip).toLowerCase()

  // Handle embedded IPv4 in IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:192.168.1.1)
  const lastColon = clean.lastIndexOf(':')
  if (lastColon !== -1 && clean.slice(lastColon + 1).includes('.')) {
    const ipv4Part = clean.slice(lastColon + 1)
    const octets = parseIpv4Octets(ipv4Part)
    if (!octets) return null
    const high = ((octets[0] << 8) | octets[1]).toString(16)
    const low = ((octets[2] << 8) | octets[3]).toString(16)
    return expandIpv6(`${clean.slice(0, lastColon)}:${high}:${low}`)
  }

  const halves = clean.split('::')
  if (halves.length > 2) return null

  const parseGroups = (part: string): number[] | null => {
    if (!part) return []
    const groups = part.split(':')
    const out: number[] = []
    for (const g of groups) {
      if (!/^[0-9a-f]{1,4}$/.test(g)) return null
      out.push(parseInt(g, 16))
    }
    return out
  }

  if (halves.length === 2) {
    const left = parseGroups(halves[0])
    const right = parseGroups(halves[1])
    if (!left || !right || left.length + right.length >= 8) return null
    const missing = 8 - (left.length + right.length)
    return [...left, ...new Array<number>(missing).fill(0), ...right]
  }

  const all = parseGroups(clean)
  if (!all || all.length !== 8) return null
  return all
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const trimmed = ip.trim()
  const family = net.isIP(trimmed)
  if (family === 4) {
    return isPrivateOrReservedIpv4(trimmed)
  }
  if (family === 6) {
    const groups = expandIpv6(trimmed)
    if (!groups) return true

    // :: (unspecified) or ::1 (loopback)
    const allZeroPrefix = groups.slice(0, 7).every((g) => g === 0)
    if (allZeroPrefix && (groups[7] === 0 || groups[7] === 1)) return true

    // IPv4-mapped IPv6 ::ffff:0:0/96 or IPv4-compatible ::/96
    const isIpv4Mapped = groups.slice(0, 5).every((g) => g === 0) && (groups[5] === 0xffff || groups[5] === 0)
    if (isIpv4Mapped) {
      const a = (groups[6] >> 8) & 0xff
      const b = groups[6] & 0xff
      const c = (groups[7] >> 8) & 0xff
      const d = groups[7] & 0xff
      return isPrivateOrReservedIpv4(`${a}.${b}.${c}.${d}`)
    }

    // fc00::/7 (Unique Local Address: fc00..fdff)
    if ((groups[0] & 0xfe00) === 0xfc00) return true
    // fe80::/10 (Link-local: fe80..febf)
    if ((groups[0] & 0xffc0) === 0xfe80) return true
    // ff00::/8 (Multicast)
    if ((groups[0] & 0xff00) === 0xff00) return true
    // 2001:db8::/32 (Documentation)
    if (groups[0] === 0x2001 && groups[1] === 0x0db8) return true

    return false
  }
  return true
}

/**
 * Resolves `hostname` via DNS (or literal IP) and verifies that the target is permitted
 * under `ALLOW_PRIVATE_HOSTS` and `ALLOWED_HOSTS`. Returns the first allowed resolved IP
 * so the caller can connect directly to that IP (preventing DNS rebinding).
 */
export async function assertHostAllowed(hostname: string, options: NetworkGuardOptions = {}): Promise<ResolvedHost> {
  const normalizedHost = hostname.trim().toLowerCase()
  if (!normalizedHost) {
    throw new BadRequestError('Hostname is required')
  }

  const allowPrivate = options.allowPrivateHosts ?? env.ALLOW_PRIVATE_HOSTS
  const allowedHosts = options.allowedHosts ?? env.ALLOWED_HOSTS

  if (allowedHosts.length > 0 && !allowedHosts.includes(normalizedHost)) {
    throw new ForbiddenError(`Target host "${hostname}" is not in ALLOWED_HOSTS`)
  }

  const ipFamily = net.isIP(normalizedHost)
  if (ipFamily === 4 || ipFamily === 6) {
    if (!allowPrivate && isPrivateOrReservedIp(normalizedHost)) {
      throw new ForbiddenError('Connections to private, loopback, or reserved IP addresses are disabled')
    }
    return { address: normalizedHost, family: ipFamily }
  }

  const lookup = options.lookupFn ?? ((host: string) => dns.lookup(host, { all: true, verbatim: true }))
  let records: Array<{ address: string; family: number }>
  try {
    records = await lookup(normalizedHost)
  } catch {
    throw new BadRequestError(`Unable to resolve hostname "${hostname}"`)
  }

  if (!records || records.length === 0) {
    throw new BadRequestError(`Unable to resolve hostname "${hostname}"`)
  }

  for (const record of records) {
    if (
      allowedHosts.length > 0 &&
      !allowedHosts.includes(normalizedHost) &&
      !allowedHosts.includes(record.address.toLowerCase())
    ) {
      throw new ForbiddenError(`Resolved address for "${hostname}" is not in ALLOWED_HOSTS`)
    }
    if (!allowPrivate && isPrivateOrReservedIp(record.address)) {
      throw new ForbiddenError(
        `Hostname "${hostname}" resolves to a restricted private or loopback IP address (${record.address})`
      )
    }
  }

  const primary = records[0]
  return {
    address: primary.address,
    family: primary.family === 6 ? 6 : 4
  }
}
