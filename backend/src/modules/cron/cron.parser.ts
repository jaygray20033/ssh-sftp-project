export interface CronJobItem {
  id: string
  expression: string
  command: string
  label: string | null
  enabled: boolean
}

type CrontabLineNode = { kind: 'raw'; text: string } | { kind: 'job'; job: CronJobItem }

export interface ParsedCrontabDocument {
  nodes: CrontabLineNode[]
  jobs: CronJobItem[]
}

const CRON_NICKNAMES = new Set([
  '@reboot',
  '@yearly',
  '@annually',
  '@monthly',
  '@weekly',
  '@daily',
  '@midnight',
  '@hourly'
])

const FIELD_RANGES: Array<{ name: string; min: number; max: number }> = [
  { name: 'minute', min: 0, max: 59 },
  { name: 'hour', min: 0, max: 23 },
  { name: 'day-of-month', min: 1, max: 31 },
  { name: 'month', min: 1, max: 12 },
  { name: 'day-of-week', min: 0, max: 7 }
]

const validateSingleCronField = (token: string, min: number, max: number): boolean => {
  if (!token || token.length > 64) return false
  const parts = token.split(',')

  for (const part of parts) {
    if (!part) return false
    const slashSplit = part.split('/')
    if (slashSplit.length > 2) return false

    const rangePart = slashSplit[0]
    const stepPart = slashSplit[1]

    if (stepPart !== undefined) {
      if (!/^\d+$/.test(stepPart)) return false
      const stepNum = Number(stepPart)
      if (stepNum < 1 || stepNum > max) return false
    }

    if (rangePart === '*') {
      continue
    }

    if (rangePart.includes('-')) {
      const bounds = rangePart.split('-')
      if (bounds.length !== 2 || !/^\d+$/.test(bounds[0]) || !/^\d+$/.test(bounds[1])) {
        return false
      }
      const start = Number(bounds[0])
      const end = Number(bounds[1])
      if (start < min || end > max || start > end) {
        return false
      }
      continue
    }

    if (!/^\d+$/.test(rangePart)) return false
    const num = Number(rangePart)
    if (num < min || num > max) return false
  }

  return true
}

/**
 * Validates standard 5-field cron expressions and `@daily`/`@reboot` nicknames (X04).
 */
export function validateCronExpression(expression: string): { valid: boolean; reason?: string } {
  const trimmed = expression.trim()
  if (!trimmed || /[\r\n\0]/.test(trimmed)) {
    return { valid: false, reason: 'Cron expression cannot be empty or multiline' }
  }

  if (trimmed.startsWith('@')) {
    if (CRON_NICKNAMES.has(trimmed.toLowerCase())) {
      return { valid: true }
    }
    return { valid: false, reason: `Unsupported cron nickname "${trimmed}"` }
  }

  const fields = trimmed.split(/\s+/)
  if (fields.length !== 5) {
    return { valid: false, reason: 'Cron expression must have exactly 5 fields (minute hour day month weekday)' }
  }

  for (let i = 0; i < 5; i++) {
    const spec = FIELD_RANGES[i]
    if (!validateSingleCronField(fields[i], spec.min, spec.max)) {
      return {
        valid: false,
        reason: `Invalid ${spec.name} field "${fields[i]}" (expected ${spec.min}-${spec.max})`
      }
    }
  }

  return { valid: true }
}

const DISABLED_PREFIX = '# SHELLDECK_DISABLED: '
const LABEL_PREFIX = '# SHELLDECK_LABEL: '

const trySplitCronLine = (line: string): { expression: string; command: string } | null => {
  const trimmed = line.trim()
  if (!trimmed || trimmed.startsWith('#')) return null
  // Environment variable assignment in crontab (e.g. PATH=/usr/bin:/bin)
  if (/^[A-Za-z_][A-Za-z0-9_]*\s*=/.test(trimmed)) return null

  if (trimmed.startsWith('@')) {
    const match = trimmed.match(/^(@[A-Za-z]+)\s+(.+)$/)
    if (!match) return null
    const check = validateCronExpression(match[1])
    if (!check.valid) return null
    return { expression: match[1].toLowerCase(), command: match[2].trim() }
  }

  const match = trimmed.match(/^(\S+\s+\S+\s+\S+\s+\S+\s+\S+)\s+(.+)$/)
  if (!match) return null
  const check = validateCronExpression(match[1])
  if (!check.valid) return null
  return { expression: match[1].replace(/\s+/g, ' '), command: match[2].trim() }
}

export function parseCrontabDocument(raw: string): ParsedCrontabDocument {
  const normalized = raw.replace(/\r\n/g, '\n')
  const lines = normalized.length > 0 ? normalized.split('\n') : []
  // Drop trailing empty line produced by trailing newline
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop()
  }

  const nodes: CrontabLineNode[] = []
  const jobs: CronJobItem[] = []
  let pendingLabel: string | null = null
  let counter = 0

  for (const line of lines) {
    if (line.startsWith(LABEL_PREFIX)) {
      pendingLabel = line.slice(LABEL_PREFIX.length).trim() || null
      continue
    }

    if (line.startsWith(DISABLED_PREFIX)) {
      const inner = line.slice(DISABLED_PREFIX.length)
      const parsedDisabled = trySplitCronLine(inner)
      if (parsedDisabled) {
        counter++
        const job: CronJobItem = {
          id: `job-${counter}`,
          expression: parsedDisabled.expression,
          command: parsedDisabled.command,
          label: pendingLabel,
          enabled: false
        }
        pendingLabel = null
        nodes.push({ kind: 'job', job })
        jobs.push(job)
        continue
      }
    }

    const parsedActive = trySplitCronLine(line)
    if (parsedActive) {
      counter++
      const job: CronJobItem = {
        id: `job-${counter}`,
        expression: parsedActive.expression,
        command: parsedActive.command,
        label: pendingLabel,
        enabled: true
      }
      pendingLabel = null
      nodes.push({ kind: 'job', job })
      jobs.push(job)
      continue
    }

    if (pendingLabel !== null) {
      nodes.push({ kind: 'raw', text: `${LABEL_PREFIX}${pendingLabel}` })
      pendingLabel = null
    }
    nodes.push({ kind: 'raw', text: line })
  }

  return { nodes, jobs }
}

export function serializeCrontabDocument(doc: ParsedCrontabDocument): string {
  const lines: string[] = []

  for (const node of doc.nodes) {
    if (node.kind === 'raw') {
      lines.push(node.text)
      continue
    }

    const { job } = node
    if (job.label && job.label.trim()) {
      lines.push(`${LABEL_PREFIX}${job.label.trim().replace(/[\r\n]+/g, ' ')}`)
    }
    const cronLine = `${job.expression} ${job.command}`
    lines.push(job.enabled ? cronLine : `${DISABLED_PREFIX}${cronLine}`)
  }

  return lines.length > 0 ? `${lines.join('\n')}\n` : ''
}
