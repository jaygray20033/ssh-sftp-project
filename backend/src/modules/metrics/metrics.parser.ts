export interface ParsedMetrics {
  cpuPercent: number
  memUsedMb: number
  memTotalMb: number
  diskUsedPercent: number
  load1: number
  load5: number
  load15: number
  uptimeSec: number
  netRxBytes: number | null
  netTxBytes: number | null
}

// The collector command marks every section with ===X===; split by those markers.
export type RawSections = Record<string, string>

export const splitSections = (output: string): RawSections => {
  const sections: RawSections = {}
  const parts = output.split(/===([A-Z0-9]+)===/)
  // split() yields: [before, name1, text1, name2, text2, ...]
  for (let i = 1; i < parts.length; i += 2) sections[parts[i]] = parts[i + 1] ?? ''
  return sections
}

/** CPU% between two /proc/stat samples; null when either sample is unusable. */
export const parseCpuPercent = (stat1: string, stat2: string): number | null => {
  const readCpu = (text: string): number[] | null => {
    const line = text.split('\n').find((l) => /^cpu\s/.test(l))
    if (!line) return null
    const values = line
      .trim()
      .split(/\s+/)
      .slice(1)
      .map(Number)
      .filter((v) => Number.isFinite(v))
    // Need at least idle (4th value) to compute the split.
    return values.length >= 4 ? values : null
  }

  const a = readCpu(stat1)
  const b = readCpu(stat2)
  if (!a || !b) return null

  const sum = (v: number[]) => v.reduce((acc, n) => acc + n, 0)
  const totalDelta = sum(b) - sum(a)
  const idleDelta = b[3] + (b[4] ?? 0) - (a[3] + (a[4] ?? 0)) // idle + iowait
  if (totalDelta < 0) return null // counters went backwards: reset or nonsense
  if (totalDelta === 0) return 0 // nothing changed between samples
  const busyPercent = ((totalDelta - idleDelta) / totalDelta) * 100
  return Math.min(100, Math.max(0, Math.round(busyPercent * 10) / 10))
}

/** MemTotal and MemAvailable (with a fallback) from /proc/meminfo, in MB. */
export const parseMeminfo = (text: string): { memUsedMb: number; memTotalMb: number } | null => {
  const read = (key: string) => {
    const match = text.match(new RegExp(`^${key}:\\s+(\\d+) kB`, 'm'))
    return match ? Number(match[1]) : null
  }
  const memTotal = read('MemTotal')
  if (memTotal === null) return null

  // Older kernels lack MemAvailable: approximate with MemFree + Buffers + Cached.
  let memAvailable = read('MemAvailable')
  if (memAvailable === null) memAvailable = (read('MemFree') ?? 0) + (read('Buffers') ?? 0) + (read('Cached') ?? 0)

  return {
    memUsedMb: Math.round((memTotal - memAvailable) / 1024),
    memTotalMb: Math.round(memTotal / 1024)
  }
}

/** Capacity percent of the root filesystem from `df -P /`. */
export const parseDisk = (text: string): number | null => {
  const line = text.split('\n').find((l) => l.includes('%'))
  if (!line) return null
  const columns = line.trim().split(/\s+/)
  const percent = Number(columns[columns.length - 2]?.replace('%', ''))
  return Number.isFinite(percent) ? percent : null
}

/** Load averages from /proc/loadavg. */
export const parseLoad = (text: string): { load1: number; load5: number; load15: number } | null => {
  const values = text.trim().split(/\s+/).slice(0, 3).map(Number)
  if (values.length < 3 || values.some((v) => !Number.isFinite(v))) return null
  return { load1: values[0], load5: values[1], load15: values[2] }
}

/** Seconds since boot from /proc/uptime. */
export const parseUptime = (text: string): number | null => {
  const value = Number(text.trim().split(/\s+/)[0])
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : null
}

/** Total rx/tx bytes from /proc/net/dev, excluding the loopback interface. */
export const parseNetDev = (text: string): { netRxBytes: number; netTxBytes: number } | null => {
  let rx = 0
  let tx = 0
  let found = false
  for (const line of text.split('\n')) {
    const match = line.match(/^\s*([A-Za-z0-9@._-]+):\s*(.*)$/)
    if (!match || match[1] === 'lo') continue
    const numbers = match[2].trim().split(/\s+/).map(Number)
    // Columns: rx bytes packets ... | tx bytes packets ...
    if (!Number.isFinite(numbers[0]) || !Number.isFinite(numbers[8])) return null
    rx += numbers[0]
    tx += numbers[8]
    found = true
  }
  return found ? { netRxBytes: rx, netTxBytes: tx } : null
}

/**
 * Parse the whole collector command output. Returns null when anything
 * essential is missing (non-Linux host, broken output, permission errors).
 */
export const parseRawSample = (output: string): ParsedMetrics | null => {
  const s = splitSections(output)

  const cpuPercent = parseCpuPercent(s['S1'] ?? '', s['S2'] ?? '')
  const mem = parseMeminfo(s['M'] ?? '')
  const disk = parseDisk(s['D'] ?? '')
  const load = parseLoad(s['L'] ?? '')
  const uptime = parseUptime(s['U'] ?? '')
  if (cpuPercent === null || !mem || disk === null || !load || uptime === null) return null

  const net = parseNetDev(s['N'] ?? '')
  return {
    cpuPercent,
    memUsedMb: mem.memUsedMb,
    memTotalMb: mem.memTotalMb,
    diskUsedPercent: disk,
    load1: load.load1,
    load5: load.load5,
    load15: load.load15,
    uptimeSec: uptime,
    netRxBytes: net?.netRxBytes ?? null,
    netTxBytes: net?.netTxBytes ?? null
  }
}
