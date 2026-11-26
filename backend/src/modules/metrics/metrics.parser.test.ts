import { describe, expect, it } from 'vitest'

import {
  parseCpuPercent,
  parseDisk,
  parseLoad,
  parseMeminfo,
  parseNetDev,
  parseRawSample,
  parseUptime
} from './metrics.parser'

// Realistic Linux output samples.
const STAT_1 = `cpu  88139 1839 32939 3466834 8419 0 1234 0 0 0
cpu0 44139 900 16500 1733417 4200 0 600 0 0 0
intr 1234567
ctxt 987654
btime 1700000000
processes 4321`

const STAT_2 = `cpu  88259 1839 32959 3466834 8439 0 1236 0 0 0
cpu0 44199 900 16510 1733417 4210 0 610 0 0 0
intr 1234689`

const MEMINFO = `MemTotal:        1996164 kB
MemFree:           88104 kB
MemAvailable:     723456 kB
Buffers:           78452 kB
Cached:           512000 kB
SwapCached:            0 kB
SwapTotal:       2097148 kB`

const DF = `Filesystem     1024-blocks     Used Available Capacity Mounted on
/dev/sda1         61255492 23903764  34198828      41% /`

const LOADAVG = `0.52 0.58 0.59 2/789 12345`

const UPTIME = `123456.78 456789.12`

const NETDEV = `Inter-|   Receive                                                |  Transmit
 face |bytes    packets    errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo: 12345      120    0    0    0     0          0         0    12345      120    0    0    0     0       0          0
  eth0: 987654     1234    0    0    0     0          0         0   567890     987    0    0    0     0       0          0
    `

const fullOutput = `===S1===\n${STAT_1}\nsleep 1\n===S2===\n${STAT_2}\n===M===\n${MEMINFO}\n===D===\n${DF}\n===L===\n${LOADAVG}\n===U===\n${UPTIME}\n===N===\n${NETDEV}`

describe('parseCpuPercent', () => {
  it('computes the busy percent between two samples', () => {
    // Total delta 162 jiffies; idle delta 20 jiffies → busy 87.7%.
    expect(parseCpuPercent(STAT_1, STAT_2)).toBe(87.7)
  })

  it('returns 0 when nothing changed', () => {
    expect(parseCpuPercent(STAT_1, STAT_1)).toBe(0)
  })

  it('caps at 100 and rejects backwards-moving counters', () => {
    const idle = 'cpu  0 0 0 1000 0 0 0 0 0 0'
    const busy = 'cpu  1000 0 0 10 0 0 0 0 0 0'
    expect(parseCpuPercent(idle, busy)).toBe(100)
    // Total delta <= 0 means nonsense samples (counter reset): no value.
    expect(parseCpuPercent(busy, idle)).toBeNull()
  })

  it('returns null for malformed samples', () => {
    expect(parseCpuPercent('cpu 1 2 3', STAT_2)).toBeNull() // too few columns
    expect(parseCpuPercent('', STAT_2)).toBeNull()
    expect(parseCpuPercent('no cpu line', STAT_2)).toBeNull()
  })
})

describe('parseMeminfo', () => {
  it('uses MemAvailable when present', () => {
    expect(parseMeminfo(MEMINFO)).toEqual({ memUsedMb: 1243, memTotalMb: 1949 })
  })

  it('falls back to MemFree + Buffers + Cached', () => {
    const old = 'MemTotal: 2048 kB\nMemFree: 100 kB\nBuffers: 20 kB\nCached: 30 kB'
    expect(parseMeminfo(old)).toEqual({ memUsedMb: 2, memTotalMb: 2 })
  })

  it('returns null without MemTotal', () => {
    expect(parseMeminfo('SwapTotal: 1024 kB')).toBeNull()
  })
})

describe('parseDisk / parseLoad / parseUptime / parseNetDev', () => {
  it('reads the capacity column of df -P', () => {
    expect(parseDisk(DF)).toBe(41)
    expect(parseDisk('no percent line here')).toBeNull()
  })

  it('reads the three load averages', () => {
    expect(parseLoad(LOADAVG)).toEqual({ load1: 0.52, load5: 0.58, load15: 0.59 })
    expect(parseLoad('1.0 2.0')).toBeNull()
    expect(parseLoad('a b c')).toBeNull()
  })

  it('reads uptime seconds', () => {
    expect(parseUptime(UPTIME)).toBe(123456)
    expect(parseUptime('not-a-number 1.0')).toBeNull()
  })

  it('sums network traffic excluding lo', () => {
    expect(parseNetDev(NETDEV)).toEqual({ netRxBytes: 987654, netTxBytes: 567890 })
    expect(parseNetDev('    lo: 12345 120 0 0 0 0 0 0 12345 120 0 0 0 0 0 0')).toBeNull() // lo only
  })
})

describe('parseRawSample', () => {
  it('parses a full realistic output', () => {
    const metrics = parseRawSample(fullOutput)
    expect(metrics).toMatchObject({
      cpuPercent: 87.7,
      memUsedMb: 1243,
      memTotalMb: 1949,
      diskUsedPercent: 41,
      load1: 0.52,
      load5: 0.58,
      load15: 0.59,
      uptimeSec: 123456,
      netRxBytes: 987654,
      netTxBytes: 567890
    })
  })

  it('returns null when a section is missing', () => {
    expect(parseRawSample('===S1===\ncpu 1 2 3 4\n')).toBeNull() // only one stat sample
    expect(parseRawSample(fullOutput.replace(DF, ''))).toBeNull() // df failed
  })

  it('returns null for non-Linux output (empty stdout)', () => {
    expect(parseRawSample('')).toBeNull()
  })

  it('returns null when the shell printed an error to stdout', () => {
    expect(parseRawSample('cat: /proc/stat: No such file or directory')).toBeNull()
  })
})
