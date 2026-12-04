export interface ProcessInfo {
  pid: number
  user: string
  cpuPercent: number | null
  memPercent: number | null
  command: string
}

export interface ListeningPortInfo {
  proto: string
  state: string
  localAddress: string
  port: number | null
  peerAddress: string
}

export interface ContainerInfo {
  id: string
  name: string
  image: string
  status: string
  ports: string
}

export interface ServiceStatusInfo {
  unit: string
  status: string
  active: boolean
  available: boolean
}

export interface SystemSnapshot {
  collectedAt: string
  processes: ProcessInfo[]
  ports: ListeningPortInfo[]
  docker: {
    available: boolean
    containers: ContainerInfo[]
  }
}

export const parseProcesses = (stdout: string): ProcessInfo[] => {
  const lines = stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  if (lines.length === 0) return []

  const header = lines[0].toUpperCase()
  const hasCpuMem = header.includes('%CPU') || header.includes('PCPU')
  const dataLines = header.startsWith('PID') ? lines.slice(1) : lines

  const results: ProcessInfo[] = []
  for (const line of dataLines) {
    if (hasCpuMem) {
      // PID USER %CPU %MEM COMMAND
      const match = /^(\d+)\s+(\S+)\s+([\d.]+)\s+([\d.]+)\s+(.+)$/.exec(line)
      if (!match) continue
      results.push({
        pid: Number(match[1]),
        user: match[2],
        cpuPercent: Number(match[3]),
        memPercent: Number(match[4]),
        command: match[5].trim()
      })
    } else {
      // BusyBox fallback: PID USER COMMAND
      const match = /^(\d+)\s+(\S+)\s+(.+)$/.exec(line)
      if (!match) continue
      results.push({
        pid: Number(match[1]),
        user: match[2],
        cpuPercent: null,
        memPercent: null,
        command: match[3].trim()
      })
    }
  }
  return results
}

const extractPort = (localAddr: string): number | null => {
  const idx = localAddr.lastIndexOf(':')
  if (idx === -1) return null
  const num = Number(localAddr.slice(idx + 1))
  return Number.isInteger(num) && num >= 0 && num <= 65535 ? num : null
}

export const parseListeningPorts = (stdout: string): ListeningPortInfo[] => {
  const lines = stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  const results: ListeningPortInfo[] = []
  for (const line of lines) {
    if (/^(State|Netid|Active|Proto)/i.test(line)) continue
    const cols = line.split(/\s+/)
    // `ss -ltn`: State Recv-Q Send-Q Local_Address:Port Peer_Address:Port
    if (cols[0] === 'LISTEN' && cols.length >= 5) {
      const localAddress = cols[3]
      results.push({
        proto: 'tcp',
        state: 'LISTEN',
        localAddress,
        port: extractPort(localAddress),
        peerAddress: cols[4]
      })
      continue
    }
    // `netstat -ltn`: Proto Recv-Q Send-Q Local_Address Foreign_Address State
    if (/^tcp6?$/i.test(cols[0]) && cols.length >= 6 && cols[5] === 'LISTEN') {
      const localAddress = cols[3]
      results.push({
        proto: cols[0].toLowerCase(),
        state: 'LISTEN',
        localAddress,
        port: extractPort(localAddress),
        peerAddress: cols[4]
      })
    }
  }
  return results
}

export const parseContainers = (stdout: string): { available: boolean; containers: ContainerInfo[] } => {
  const trimmed = stdout.trim()
  if (trimmed === '__NO_DOCKER__' || trimmed === '__DOCKER_ERR__') {
    return { available: false, containers: [] }
  }
  if (!trimmed) {
    return { available: true, containers: [] }
  }

  const containers: ContainerInfo[] = []
  for (const line of trimmed.split(/\r?\n/)) {
    if (!line.trim()) continue
    if (line.trim() === '__NO_DOCKER__' || line.trim() === '__DOCKER_ERR__') {
      return { available: false, containers: [] }
    }
    const [id = '', name = '', image = '', status = '', ports = ''] = line.split('\t')
    if (!id) continue
    containers.push({
      id: id.slice(0, 12),
      name,
      image,
      status,
      ports
    })
  }
  return { available: true, containers }
}

export const parseSnapshot = (stdout: string): Omit<SystemSnapshot, 'collectedAt'> => {
  const psIdx = stdout.indexOf('===PS===')
  const ssIdx = stdout.indexOf('===SS===')
  const dkIdx = stdout.indexOf('===DOCKER===')

  const psRaw = psIdx !== -1 && ssIdx !== -1 ? stdout.slice(psIdx + 8, ssIdx) : ''
  const ssRaw = ssIdx !== -1 && dkIdx !== -1 ? stdout.slice(ssIdx + 8, dkIdx) : ''
  const dkRaw = dkIdx !== -1 ? stdout.slice(dkIdx + 12) : ''

  return {
    processes: parseProcesses(psRaw),
    ports: parseListeningPorts(ssRaw),
    docker: parseContainers(dkRaw)
  }
}

export const parseServiceStatus = (unit: string, stdout: string): ServiceStatusInfo => {
  const firstLine = stdout.trim().split(/\r?\n/)[0]?.trim() ?? ''
  if (firstLine === '__NO_SYSTEMCTL__') {
    return { unit, status: 'unavailable', active: false, available: false }
  }
  const status = firstLine || 'unknown'
  return {
    unit,
    status,
    active: status === 'active',
    available: true
  }
}
