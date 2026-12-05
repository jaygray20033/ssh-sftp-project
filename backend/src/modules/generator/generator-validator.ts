import YAML from 'yaml'

export interface GeneratedFileItem {
  path: string
  content: string
  category?: string
  description?: string
}

export interface FileValidationIssue {
  path: string
  message: string
}

export interface ValidationReport {
  valid: boolean
  issues: FileValidationIssue[]
}

const VALID_DOCKER_INSTRUCTIONS = new Set([
  'FROM',
  'ARG',
  'ENV',
  'WORKDIR',
  'COPY',
  'ADD',
  'RUN',
  'EXPOSE',
  'USER',
  'CMD',
  'ENTRYPOINT',
  'HEALTHCHECK',
  'LABEL',
  'VOLUME',
  'STOPSIGNAL',
  'SHELL',
  'ONBUILD'
])

// High-confidence patterns indicating an actual secret accidentally leaked into generated output.
const REAL_SECRET_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Private key PEM block', regex: /-----BEGIN (?:RSA |OPENSSH |EC |DSA )?PRIVATE KEY-----/ },
  { label: 'GitHub PAT token', regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b/ },
  { label: 'GitHub fine-grained token', regex: /\bgithub_pat_[A-Za-z0-9_]{40,}\b/ },
  { label: 'GitLab PAT token', regex: /\bglpat-[A-Za-z0-9_-]{20,}\b/ },
  { label: 'OpenAI API key', regex: /\bsk-(?:proj-)?[A-Za-z0-9_-]{24,}\b/ },
  { label: 'ShellDeck encrypted ciphertext', regex: /\bv1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+\b/ }
]

/**
 * Checks whether a file has leftover unrendered Handlebars mustaches (`{{foo}}`)
 * while allowing legitimate GitHub Actions expressions (`${{ ... }}`).
 */
const hasUnrenderedHandlebarsTag = (content: string): boolean => {
  const strippedGitHubExprs = content.replace(/\$\{\{[\s\S]*?\}\}/g, '')
  return /\{\{[\s\S]*?\}\}/.test(strippedGitHubExprs)
}

const scanForLeakedSecrets = (path: string, content: string, issues: FileValidationIssue[]): void => {
  for (const pattern of REAL_SECRET_PATTERNS) {
    if (pattern.regex.test(content)) {
      issues.push({ path, message: `Detected potential secret in generated output: ${pattern.label}` })
    }
  }
}

const isRecord = (val: unknown): val is Record<string, unknown> =>
  Boolean(val && typeof val === 'object' && !Array.isArray(val))

export function validateGitHubWorkflowYaml(path: string, content: string): FileValidationIssue[] {
  const issues: FileValidationIssue[] = []
  const doc = YAML.parseDocument(content, { strict: true, uniqueKeys: true })

  for (const err of doc.errors) {
    issues.push({ path, message: `YAML syntax error: ${err.message}` })
  }
  if (issues.length > 0) return issues

  const parsed: unknown = doc.toJS()
  if (!isRecord(parsed)) {
    issues.push({ path, message: 'GitHub workflow root must be a YAML mapping' })
    return issues
  }

  if (typeof parsed.name !== 'string' || parsed.name.trim().length === 0) {
    issues.push({ path, message: 'GitHub workflow must define a non-empty string "name"' })
  }

  if (!isRecord(parsed.on)) {
    issues.push({ path, message: 'GitHub workflow must define an "on" trigger mapping' })
  }

  if (!isRecord(parsed.jobs) || Object.keys(parsed.jobs).length === 0) {
    issues.push({ path, message: 'GitHub workflow must define at least one job under "jobs"' })
    return issues
  }

  const jobNames = new Set(Object.keys(parsed.jobs))

  for (const [jobId, jobVal] of Object.entries(parsed.jobs)) {
    if (!isRecord(jobVal)) {
      issues.push({ path, message: `Job "${jobId}" must be a mapping` })
      continue
    }
    if (typeof jobVal['runs-on'] !== 'string' || jobVal['runs-on'].trim().length === 0) {
      issues.push({ path, message: `Job "${jobId}" must specify "runs-on"` })
    }
    if (jobVal.needs !== undefined) {
      const needsList = Array.isArray(jobVal.needs) ? jobVal.needs : [jobVal.needs]
      for (const dep of needsList) {
        if (typeof dep !== 'string' || !jobNames.has(dep)) {
          issues.push({ path, message: `Job "${jobId}" references unknown dependency "${String(dep)}" in "needs"` })
        }
      }
    }
    if (!Array.isArray(jobVal.steps) || jobVal.steps.length === 0) {
      issues.push({ path, message: `Job "${jobId}" must have a non-empty "steps" list` })
      continue
    }

    for (const [idx, step] of jobVal.steps.entries()) {
      if (!isRecord(step)) {
        issues.push({ path, message: `Job "${jobId}" step #${idx + 1} must be a mapping` })
        continue
      }
      const hasUses = typeof step.uses === 'string' && step.uses.trim().length > 0
      const hasRun = typeof step.run === 'string' && step.run.trim().length > 0
      if (!hasUses && !hasRun) {
        issues.push({ path, message: `Job "${jobId}" step #${idx + 1} must have either "uses" or "run"` })
      }
      if (hasUses && !/@v?\d+/.test(step.uses as string)) {
        issues.push({
          path,
          message: `Job "${jobId}" step #${idx + 1} action "${step.uses as string}" must pin a version`
        })
      }
    }
  }

  return issues
}

export function validateGitLabCiYaml(path: string, content: string): FileValidationIssue[] {
  const issues: FileValidationIssue[] = []
  const doc = YAML.parseDocument(content, { strict: true, uniqueKeys: true })

  for (const err of doc.errors) {
    issues.push({ path, message: `YAML syntax error: ${err.message}` })
  }
  if (issues.length > 0) return issues

  const parsed: unknown = doc.toJS()
  if (!isRecord(parsed)) {
    issues.push({ path, message: 'GitLab CI root must be a YAML mapping' })
    return issues
  }

  if (!Array.isArray(parsed.stages) || parsed.stages.length === 0) {
    issues.push({ path, message: 'GitLab CI must declare a non-empty "stages" array' })
    return issues
  }

  const stageSet = new Set(parsed.stages.filter((s): s is string => typeof s === 'string'))
  const reservedTopKeys = new Set([
    'stages',
    'variables',
    'default',
    'include',
    'workflow',
    'cache',
    'image',
    'before_script',
    'after_script'
  ])

  let jobCount = 0
  for (const [key, val] of Object.entries(parsed)) {
    if (reservedTopKeys.has(key) || key.startsWith('.')) continue
    if (!isRecord(val)) {
      issues.push({ path, message: `GitLab CI entry "${key}" must be a job mapping` })
      continue
    }
    jobCount++
    if (typeof val.stage !== 'string' || !stageSet.has(val.stage)) {
      issues.push({ path, message: `GitLab CI job "${key}" references undeclared stage "${String(val.stage)}"` })
    }
    if (
      !Array.isArray(val.script) ||
      val.script.length === 0 ||
      !val.script.every((s) => typeof s === 'string' && s.trim().length > 0)
    ) {
      issues.push({ path, message: `GitLab CI job "${key}" must contain a non-empty "script" string array` })
    }
  }

  if (jobCount === 0) {
    issues.push({ path, message: 'GitLab CI must define at least one job' })
  }

  return issues
}

export function validateDockerComposeYaml(path: string, content: string): FileValidationIssue[] {
  const issues: FileValidationIssue[] = []
  const doc = YAML.parseDocument(content, { strict: true, uniqueKeys: true })

  for (const err of doc.errors) {
    issues.push({ path, message: `YAML syntax error: ${err.message}` })
  }
  if (issues.length > 0) return issues

  const parsed: unknown = doc.toJS()
  if (!isRecord(parsed) || !isRecord(parsed.services) || Object.keys(parsed.services).length === 0) {
    issues.push({ path, message: 'docker-compose.yml must define a non-empty "services" mapping' })
    return issues
  }

  for (const [svcName, svc] of Object.entries(parsed.services)) {
    if (!isRecord(svc)) {
      issues.push({ path, message: `Service "${svcName}" must be a mapping` })
      continue
    }
    if (!svc.image && !svc.build) {
      issues.push({ path, message: `Service "${svcName}" must define either "image" or "build"` })
    }
  }

  return issues
}

export function validateDockerfile(path: string, content: string): FileValidationIssue[] {
  const issues: FileValidationIssue[] = []
  const rawLines = content.split(/\r?\n/)

  // Join backslash line continuations.
  const logicalLines: string[] = []
  let buffer = ''
  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim()
    if (!trimmed || trimmed.startsWith('#')) {
      if (!buffer) continue
    }
    if (trimmed.endsWith('\\')) {
      buffer += `${trimmed.slice(0, -1)} `
    } else {
      buffer += trimmed
      if (buffer.trim()) logicalLines.push(buffer.trim())
      buffer = ''
    }
  }
  if (buffer.trim()) logicalLines.push(buffer.trim())

  if (logicalLines.length === 0) {
    issues.push({ path, message: 'Dockerfile cannot be empty' })
    return issues
  }

  let seenFrom = false
  let prevInstruction = ''
  const declaredStages = new Set<string>()

  for (const line of logicalLines) {
    const match = line.match(/^([A-Za-z]+)\s+(.*)$/)
    if (!match) {
      issues.push({ path, message: `Malformed Dockerfile instruction: "${line}"` })
      continue
    }

    const instr = match[1].toUpperCase()
    const rest = match[2].trim()

    if (!VALID_DOCKER_INSTRUCTIONS.has(instr)) {
      issues.push({ path, message: `Unknown Dockerfile instruction "${instr}"` })
      continue
    }

    if (!seenFrom && instr !== 'ARG' && instr !== 'FROM') {
      issues.push({ path, message: `First Dockerfile instruction must be FROM (or ARG), got "${instr}"` })
    }

    if (instr === 'FROM') {
      seenFrom = true
      prevInstruction = ''
      const fromMatch = rest.match(/^([^\s]+)(?:\s+AS\s+([A-Za-z0-9._-]+))?$/i)
      if (!fromMatch) {
        issues.push({ path, message: `Invalid FROM syntax: "${line}"` })
      } else {
        const imageRef = fromMatch[1]
        const stageName = fromMatch[2]
        if (!imageRef.includes(':') && !imageRef.includes('@') && imageRef !== 'scratch') {
          issues.push({ path, message: `FROM image "${imageRef}" must pin an explicit tag` })
        }
        if (imageRef.endsWith(':latest')) {
          issues.push({ path, message: `FROM image "${imageRef}" must not use floating ":latest" tag` })
        }
        if (stageName) declaredStages.add(stageName)
      }
      continue
    }

    if (instr === 'WORKDIR' && !rest.startsWith('/')) {
      issues.push({ path, message: `WORKDIR "${rest}" must be an absolute path` })
    }

    if (instr === 'COPY') {
      const fromFlag = rest.match(/--from=([^\s]+)/)
      if (fromFlag) {
        const stageRef = fromFlag[1]
        if (!/^\d+$/.test(stageRef) && !declaredStages.has(stageRef)) {
          issues.push({ path, message: `COPY --from=${stageRef} references an undeclared build stage` })
        }
      }
    }

    if ((instr === 'CMD' || instr === 'ENTRYPOINT') && !rest.startsWith('[')) {
      issues.push({ path, message: `${instr} must use JSON exec array form (e.g. ["cmd", "arg"])` })
    }

    if (instr === 'RUN' && prevInstruction === 'RUN') {
      issues.push({ path, message: 'Consecutive RUN instructions should be consolidated' })
    }

    prevInstruction = instr
  }

  if (!seenFrom) {
    issues.push({ path, message: 'Dockerfile must contain at least one FROM instruction' })
  }

  return issues
}

export function validateNginxConfig(path: string, content: string): FileValidationIssue[] {
  const issues: FileValidationIssue[] = []
  let depth = 0
  for (const ch of content) {
    if (ch === '{') depth++
    else if (ch === '}') depth--
    if (depth < 0) {
      issues.push({ path, message: 'Unbalanced closing brace "}" in Nginx config' })
      return issues
    }
  }
  if (depth !== 0) {
    issues.push({ path, message: 'Unbalanced braces in Nginx config' })
  }
  if (!/\bserver\s*\{/.test(content)) {
    issues.push({ path, message: 'Nginx config must contain at least one server {} block' })
  }
  if (!/\bssl_certificate\b/.test(content)) {
    issues.push({ path, message: 'Nginx config must include HTTPS ssl_certificate configuration' })
  }
  return issues
}

export function validatePm2Ecosystem(path: string, content: string): FileValidationIssue[] {
  const issues: FileValidationIssue[] = []
  if (!content.includes('module.exports') || !content.includes('apps:')) {
    issues.push({ path, message: 'PM2 ecosystem config must export an "apps" array via module.exports' })
  }
  let braces = 0
  let brackets = 0
  for (const ch of content) {
    if (ch === '{') braces++
    else if (ch === '}') braces--
    else if (ch === '[') brackets++
    else if (ch === ']') brackets--
    if (braces < 0 || brackets < 0) {
      issues.push({ path, message: 'Unbalanced delimiters in PM2 ecosystem config' })
      return issues
    }
  }
  if (braces !== 0 || brackets !== 0) {
    issues.push({ path, message: 'Unclosed brace or bracket in PM2 ecosystem config' })
  }
  return issues
}

/**
 * Validates all generated CI/CD & infrastructure files (C03, C07, C08).
 */
export function validateGeneratedFiles(files: GeneratedFileItem[]): ValidationReport {
  const issues: FileValidationIssue[] = []

  if (!Array.isArray(files) || files.length === 0) {
    return { valid: false, issues: [{ path: '*', message: 'Generated file list cannot be empty' }] }
  }

  for (const file of files) {
    const filePath = file.path.trim()
    const content = file.content

    if (!content || content.trim().length === 0) {
      issues.push({ path: filePath, message: 'Generated file content is empty' })
      continue
    }

    if (hasUnrenderedHandlebarsTag(content)) {
      issues.push({ path: filePath, message: 'File contains unrendered Handlebars template syntax' })
    }

    scanForLeakedSecrets(filePath, content, issues)

    const lowerPath = filePath.toLowerCase()
    if (lowerPath.startsWith('.github/workflows/') && (lowerPath.endsWith('.yml') || lowerPath.endsWith('.yaml'))) {
      issues.push(...validateGitHubWorkflowYaml(filePath, content))
    } else if (lowerPath === '.gitlab-ci.yml' || lowerPath.endsWith('/.gitlab-ci.yml')) {
      issues.push(...validateGitLabCiYaml(filePath, content))
    } else if (
      lowerPath === 'docker-compose.yml' ||
      lowerPath === 'docker-compose.yaml' ||
      lowerPath.endsWith('/docker-compose.yml')
    ) {
      issues.push(...validateDockerComposeYaml(filePath, content))
    } else if (lowerPath === 'dockerfile' || lowerPath.endsWith('/dockerfile')) {
      issues.push(...validateDockerfile(filePath, content))
    } else if (lowerPath.endsWith('.conf')) {
      issues.push(...validateNginxConfig(filePath, content))
    } else if (lowerPath.includes('ecosystem.config.')) {
      issues.push(...validatePm2Ecosystem(filePath, content))
    } else if (lowerPath.endsWith('.yml') || lowerPath.endsWith('.yaml')) {
      const doc = YAML.parseDocument(content, { strict: true, uniqueKeys: true })
      for (const err of doc.errors) {
        issues.push({ path: filePath, message: `YAML syntax error: ${err.message}` })
      }
    }
  }

  return {
    valid: issues.length === 0,
    issues
  }
}
