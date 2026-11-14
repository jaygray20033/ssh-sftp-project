import { describe, expect, it } from 'vitest'

import { ForbiddenError } from '@common/errors'

import { assertHostAllowed, isPrivateOrReservedIp } from './network-guard'

describe('network-guard', () => {
  describe('isPrivateOrReservedIp', () => {
    it('blocks loopback, private, link-local, and cloud metadata IPv4 ranges', () => {
      expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true)
      expect(isPrivateOrReservedIp('127.255.255.254')).toBe(true)
      expect(isPrivateOrReservedIp('0.0.0.0')).toBe(true)
      expect(isPrivateOrReservedIp('10.0.0.1')).toBe(true)
      expect(isPrivateOrReservedIp('10.255.255.255')).toBe(true)
      expect(isPrivateOrReservedIp('172.16.0.1')).toBe(true)
      expect(isPrivateOrReservedIp('172.31.255.255')).toBe(true)
      expect(isPrivateOrReservedIp('192.168.0.1')).toBe(true)
      expect(isPrivateOrReservedIp('192.168.1.254')).toBe(true)
      expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true)
      expect(isPrivateOrReservedIp('100.64.0.1')).toBe(true)
    })

    it('allows public IPv4 addresses', () => {
      expect(isPrivateOrReservedIp('8.8.8.8')).toBe(false)
      expect(isPrivateOrReservedIp('1.1.1.1')).toBe(false)
      expect(isPrivateOrReservedIp('172.15.255.255')).toBe(false)
      expect(isPrivateOrReservedIp('172.32.0.1')).toBe(false)
    })

    it('blocks loopback, link-local, unique-local, and IPv4-mapped private IPv6 addresses', () => {
      expect(isPrivateOrReservedIp('::1')).toBe(true)
      expect(isPrivateOrReservedIp('::')).toBe(true)
      expect(isPrivateOrReservedIp('fc00::1')).toBe(true)
      expect(isPrivateOrReservedIp('fd12:3456:789a::1')).toBe(true)
      expect(isPrivateOrReservedIp('fe80::1')).toBe(true)
      expect(isPrivateOrReservedIp('::ffff:127.0.0.1')).toBe(true)
      expect(isPrivateOrReservedIp('::ffff:169.254.169.254')).toBe(true)
    })

    it('allows public IPv6 addresses', () => {
      expect(isPrivateOrReservedIp('2606:4700:4700::1111')).toBe(false)
      expect(isPrivateOrReservedIp('2001:4860:4860::8888')).toBe(false)
    })
  })

  describe('assertHostAllowed', () => {
    it('rejects private IP literals when allowPrivateHosts is false', async () => {
      await expect(assertHostAllowed('127.0.0.1', { allowPrivateHosts: false, allowedHosts: [] })).rejects.toThrow(
        ForbiddenError
      )
      await expect(
        assertHostAllowed('169.254.169.254', { allowPrivateHosts: false, allowedHosts: [] })
      ).rejects.toThrow(ForbiddenError)
      await expect(assertHostAllowed('::1', { allowPrivateHosts: false, allowedHosts: [] })).rejects.toThrow(
        ForbiddenError
      )
    })

    it('allows private IP literals when allowPrivateHosts is true', async () => {
      const res = await assertHostAllowed('127.0.0.1', { allowPrivateHosts: true, allowedHosts: [] })
      expect(res).toEqual({ address: '127.0.0.1', family: 4 })
    })

    it('rejects hostnames that resolve to private IPs when allowPrivateHosts is false', async () => {
      const fakeLookup = async () => [{ address: '192.168.1.50', family: 4 }]
      await expect(
        assertHostAllowed('internal.example.com', {
          allowPrivateHosts: false,
          allowedHosts: [],
          lookupFn: fakeLookup
        })
      ).rejects.toThrow(ForbiddenError)
    })

    it('allows hostnames that resolve to public IPs and returns resolved address', async () => {
      const fakeLookup = async () => [{ address: '93.184.216.34', family: 4 }]
      const res = await assertHostAllowed('example.com', {
        allowPrivateHosts: false,
        allowedHosts: [],
        lookupFn: fakeLookup
      })
      expect(res).toEqual({ address: '93.184.216.34', family: 4 })
    })

    it('enforces ALLOWED_HOSTS allowlist when configured', async () => {
      await expect(
        assertHostAllowed('8.8.8.8', {
          allowPrivateHosts: false,
          allowedHosts: ['1.1.1.1', 'bastion.example.com']
        })
      ).rejects.toThrow(ForbiddenError)

      const res = await assertHostAllowed('1.1.1.1', {
        allowPrivateHosts: false,
        allowedHosts: ['1.1.1.1']
      })
      expect(res.address).toBe('1.1.1.1')
    })
  })
})
