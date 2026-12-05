import axios from 'axios'

import type { AiProvider } from '@common/constants/generator.constant'
import { BadRequestError, ForbiddenError } from '@common/errors'
import { CryptoService } from '@common/services'
import { maskSecrets } from '@common/utils/mask-secrets'

import { isForbiddenSecretFilePath, type AiManifestSuggestionBody, type UpdateAiSettingsBody } from './dto'
import GeneratorIntegrationRepository from './generator-integration.repository'
import { validateGeneratedFiles } from './generator-validator'

import type { RenderedGeneratorFile } from './template.engine'

export interface AiSettingsView {
  enabled: boolean
  provider: AiProvider
  model: string
  hasApiKey: boolean
}

export interface SanitizedAiManifestPayload {
  stack: {
    language: string
    framework: string
    packageManager: string
    nodeVersion: string
    phpVersion: string
    pythonVersion: string
    appPort: number
    hasDocker: boolean
    hasDockerCompose: boolean
  }
  options: {
    provider: string
    deployTarget: string
    branch: string
    enableCache: boolean
    enableTests: boolean
    enableLint: boolean
  }
  fileList: string[]
  redactedManifests: Record<string, unknown>
  promptHint: string | null
}

export interface AiSuggestionResult {
  files: RenderedGeneratorFile[]
  notes: string[]
  sentPayload: SanitizedAiManifestPayload
}

export interface AiHttpRequest {
  url: string
  headers: Record<string, string>
  data: unknown
}

export interface AiHttpResponse {
  status: number
  data: unknown
}

export type AiHttpTransport = (req: AiHttpRequest) => Promise<AiHttpResponse>

const DEFAULT_MODELS: Record<AiProvider, string> = {
  openai: 'gpt-4o-mini',
  gemini: 'gemini-2.0-flash'
}

const defaultAiTransport: AiHttpTransport = async (req) => {
  const res = await axios.post(req.url, req.data, {
    headers: req.headers,
    timeout: 25_000,
    validateStatus: () => true
  })
  return { status: res.status, data: res.data }
}

const TOKEN_SCRUB_PATTERNS: RegExp[] = [
  /https?:\/\/[^/\s:@]+:[^/\s@]+@/gi,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bglpat-[A-Za-z0-9_-]{16,}\b/g,
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g
]

const scrubSensitiveStrings = (raw: string): string => {
  let clean = raw
  for (const pattern of TOKEN_SCRUB_PATTERNS) {
    clean = clean.replace(pattern, '<REDACTED>')
  }
  return clean
}

const sanitizePackageJson = (raw: string): Record<string, unknown> | null => {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const obj = parsed as Record<string, unknown>

    const pickStringMap = (mapVal: unknown): Record<string, string> | undefined => {
      if (!mapVal || typeof mapVal !== 'object' || Array.isArray(mapVal)) return undefined
      const out: Record<string, string> = {}
      for (const [k, v] of Object.entries(mapVal as Record<string, unknown>).slice(0, 60)) {
        if (typeof v === 'string') {
          out[k] = scrubSensitiveStrings(v.slice(0, 160))
        }
      }
      return Object.keys(out).length > 0 ? out : undefined
    }

    return {
      name: typeof obj.name === 'string' ? scrubSensitiveStrings(obj.name.slice(0, 80)) : undefined,
      packageManager: typeof obj.packageManager === 'string' ? obj.packageManager.slice(0, 40) : undefined,
      engines: pickStringMap(obj.engines),
      scripts: pickStringMap(obj.scripts),
      dependencies: pickStringMap(obj.dependencies),
      devDependencies: pickStringMap(obj.devDependencies)
    }
  } catch {
    return null
  }
}

const sanitizeComposerJson = (raw: string): Record<string, unknown> | null => {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const obj = parsed as Record<string, unknown>
    const pickDeps = (val: unknown): Record<string, string> | undefined => {
      if (!val || typeof val !== 'object' || Array.isArray(val)) return undefined
      const out: Record<string, string> = {}
      for (const [k, v] of Object.entries(val as Record<string, unknown>).slice(0, 60)) {
        if (typeof v === 'string') out[k] = scrubSensitiveStrings(v.slice(0, 80))
      }
      return out
    }
    return {
      require: pickDeps(obj.require),
      'require-dev': pickDeps(obj['require-dev'])
    }
  } catch {
    return null
  }
}

const sanitizeDockerfilePreview = (raw: string): string =>
  raw
    .split(/\r?\n/)
    .slice(0, 50)
    .map((line) => {
      const trimmed = line.trim()
      if (/^ENV\s+/i.test(trimmed)) {
        // Redact ENV values in case a developer hardcoded secrets in their existing Dockerfile.
        return trimmed.replace(/^(ENV\s+[A-Za-z0-9_]+)\s*=.*$/i, '$1=<REDACTED>')
      }
      return scrubSensitiveStrings(trimmed)
    })
    .filter(Boolean)
    .join('\n')

/**
 * Pure manifest redactor for BYOK AI suggestions (C07):
 * - Drops `.env*`, `*secret*`, `*key*`, `*.pem` files completely.
 * - Extracts only dependency/script metadata from manifests.
 * - Produces the exact JSON structure displayed to the user prior to sending.
 */
export function buildSanitizedAiPayload(input: AiManifestSuggestionBody): SanitizedAiManifestPayload {
  const safeFileList = (input.files ?? [])
    .map((f) => f.trim().replace(/\\/g, '/'))
    .filter((f) => f.length > 0 && !isForbiddenSecretFilePath(f) && !/secret|credential|password/i.test(f))
    .slice(0, 150)

  const redactedManifests: Record<string, unknown> = {}

  if (input.contents) {
    for (const [rawPath, content] of Object.entries(input.contents)) {
      const norm = rawPath.trim().replace(/\\/g, '/')
      if (isForbiddenSecretFilePath(norm) || /secret|credential|password/i.test(norm)) {
        continue
      }
      const lowerBase = (norm.split('/').pop() ?? norm).toLowerCase()

      if (lowerBase === 'package.json') {
        const cleanPkg = sanitizePackageJson(content)
        if (cleanPkg) redactedManifests['package.json'] = cleanPkg
      } else if (lowerBase === 'composer.json') {
        const cleanComp = sanitizeComposerJson(content)
        if (cleanComp) redactedManifests['composer.json'] = cleanComp
      } else if (lowerBase === 'requirements.txt') {
        const deps = content
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l && !l.startsWith('#') && !l.startsWith('--'))
          .slice(0, 60)
          .map(scrubSensitiveStrings)
        redactedManifests['requirements.txt'] = deps
      } else if (lowerBase === 'dockerfile') {
        redactedManifests.Dockerfile = sanitizeDockerfilePreview(content)
      }
    }
  }

  return {
    stack: {
      language: input.stack.language,
      framework: input.stack.framework,
      packageManager: input.stack.packageManager,
      nodeVersion: input.stack.nodeVersion,
      phpVersion: input.stack.phpVersion,
      pythonVersion: input.stack.pythonVersion,
      appPort: input.stack.appPort,
      hasDocker: input.stack.hasDocker,
      hasDockerCompose: input.stack.hasDockerCompose
    },
    options: {
      provider: input.options.provider,
      deployTarget: input.options.deployTarget,
      branch: input.options.branch,
      enableCache: input.options.enableCache,
      enableTests: input.options.enableTests,
      enableLint: input.options.enableLint
    },
    fileList: safeFileList,
    redactedManifests,
    promptHint: input.promptHint ? scrubSensitiveStrings(input.promptHint) : null
  }
}

const isRecord = (val: unknown): val is Record<string, unknown> =>
  Boolean(val && typeof val === 'object' && !Array.isArray(val))

const extractJsonBlock = (text: string): unknown => {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenced ? fenced[1].trim() : text.trim()
  return JSON.parse(candidate)
}

class GeneratorAiService {
  private static transport: AiHttpTransport = defaultAiTransport

  static setTransportForTests(customTransport: AiHttpTransport | null): void {
    this.transport = customTransport ?? defaultAiTransport
  }

  static async getSettings(userId: string): Promise<AiSettingsView> {
    const integration = await GeneratorIntegrationRepository.findByUserId(userId)
    const provider: AiProvider = integration?.aiProvider ?? 'openai'
    return {
      enabled: Boolean(integration?.aiEnabled),
      provider,
      model: integration?.aiModel ?? DEFAULT_MODELS[provider],
      hasApiKey: Boolean(integration?.aiEncryptedApiKey)
    }
  }

  static async updateSettings(userId: string, body: UpdateAiSettingsBody): Promise<AiSettingsView> {
    const existing = await GeneratorIntegrationRepository.findByUserId(userId)
    const trimmedKey = body.apiKey?.trim() ?? ''

    const nextEncryptedKey = trimmedKey ? CryptoService.encrypt(trimmedKey) : (existing?.aiEncryptedApiKey ?? null)

    if (body.enabled && !nextEncryptedKey) {
      throw new BadRequestError('An API key is required before enabling AI suggestions')
    }

    const saved = await GeneratorIntegrationRepository.upsertForUser(userId, {
      aiEnabled: body.enabled,
      aiProvider: body.provider,
      aiModel: body.model?.trim() || DEFAULT_MODELS[body.provider],
      aiEncryptedApiKey: nextEncryptedKey
    })

    return {
      enabled: saved.aiEnabled,
      provider: saved.aiProvider,
      model: saved.aiModel ?? DEFAULT_MODELS[saved.aiProvider],
      hasApiKey: Boolean(saved.aiEncryptedApiKey)
    }
  }

  static async deleteApiKey(userId: string): Promise<AiSettingsView> {
    const existing = await GeneratorIntegrationRepository.findByUserId(userId)
    if (!existing) {
      return {
        enabled: false,
        provider: 'openai',
        model: DEFAULT_MODELS.openai,
        hasApiKey: false
      }
    }

    if (!existing.githubEncryptedToken) {
      await GeneratorIntegrationRepository.deleteByUserId(userId)
      return {
        enabled: false,
        provider: 'openai',
        model: DEFAULT_MODELS.openai,
        hasApiKey: false
      }
    }

    const updated = await GeneratorIntegrationRepository.upsertForUser(userId, {
      aiEnabled: false,
      aiEncryptedApiKey: null
    })

    return {
      enabled: false,
      provider: updated.aiProvider,
      model: updated.aiModel ?? DEFAULT_MODELS[updated.aiProvider],
      hasApiKey: false
    }
  }

  static preparePayload(body: AiManifestSuggestionBody): { payload: SanitizedAiManifestPayload } {
    return { payload: buildSanitizedAiPayload(body) }
  }

  /**
   * Calls the user's configured AI provider ONLY when `aiEnabled === true` (C07).
   * Validates every returned file with `validateGeneratedFiles` before returning to the user.
   */
  static async suggest(userId: string, body: AiManifestSuggestionBody): Promise<AiSuggestionResult> {
    const integration = await GeneratorIntegrationRepository.findByUserId(userId)

    // Hard gate: zero outbound network calls when AI is disabled.
    if (!integration || !integration.aiEnabled) {
      throw new ForbiddenError('AI suggestions are disabled. Enable AI in settings or use offline templates.')
    }

    if (!integration.aiEncryptedApiKey) {
      throw new BadRequestError('AI API key is missing')
    }

    let apiKey: string
    try {
      apiKey = CryptoService.decrypt(integration.aiEncryptedApiKey)
    } catch {
      throw new BadRequestError('Stored AI API key could not be decrypted; please enter it again')
    }

    const sentPayload = buildSanitizedAiPayload(body)
    const provider = integration.aiProvider
    const model = integration.aiModel ?? DEFAULT_MODELS[provider]

    const systemPrompt = [
      'You are a senior DevOps engineer generating production-grade CI/CD files for ShellDeck.',
      'Return ONLY valid JSON matching: {"files":[{"path":"string","content":"string","category":"ci|cd|docker|infra|process","description":"string"}],"notes":["string"]}.',
      'Never include real secrets; use ${{ secrets.NAME }} for GitHub Actions or $NAME for GitLab CI.',
      'Pin all Docker image tags (no :latest), use JSON array CMD in Dockerfiles, and ensure strict YAML syntax.'
    ].join(' ')

    let rawAiText: string
    try {
      if (provider === 'gemini') {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`
        const res = await this.transport({
          url,
          headers: { 'Content-Type': 'application/json' },
          data: {
            contents: [
              {
                role: 'user',
                parts: [{ text: `${systemPrompt}\n\nSanitized project manifest:\n${JSON.stringify(sentPayload)}` }]
              }
            ],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.2 }
          }
        })
        if (res.status < 200 || res.status >= 300 || !isRecord(res.data)) {
          throw new BadRequestError(`Gemini API returned HTTP ${res.status}`)
        }
        const candidates = Array.isArray(res.data.candidates) ? res.data.candidates : []
        const first = isRecord(candidates[0]) && isRecord(candidates[0].content) ? candidates[0].content : null
        const parts = first && Array.isArray(first.parts) ? first.parts : []
        rawAiText = isRecord(parts[0]) && typeof parts[0].text === 'string' ? parts[0].text : ''
      } else {
        const res = await this.transport({
          url: 'https://api.openai.com/v1/chat/completions',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
          },
          data: {
            model,
            temperature: 0.2,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: JSON.stringify(sentPayload) }
            ]
          }
        })
        if (res.status < 200 || res.status >= 300 || !isRecord(res.data)) {
          throw new BadRequestError(`OpenAI API returned HTTP ${res.status}`)
        }
        const choices = Array.isArray(res.data.choices) ? res.data.choices : []
        const msg = isRecord(choices[0]) && isRecord(choices[0].message) ? choices[0].message : null
        rawAiText = msg && typeof msg.content === 'string' ? msg.content : ''
      }
    } catch (err) {
      if (err instanceof BadRequestError || err instanceof ForbiddenError) throw err
      const safeErr = maskSecrets(err instanceof Error ? err.message : 'AI provider request failed', [
        apiKey,
        encodeURIComponent(apiKey)
      ])
      throw new BadRequestError(`AI request failed: ${safeErr}`)
    }

    let parsedJson: unknown
    try {
      parsedJson = extractJsonBlock(rawAiText)
    } catch {
      throw new BadRequestError('AI response was not valid JSON')
    }

    if (!isRecord(parsedJson) || !Array.isArray(parsedJson.files) || parsedJson.files.length === 0) {
      throw new BadRequestError('AI response did not contain any generated files')
    }

    const allowedCategories = new Set(['ci', 'cd', 'docker', 'infra', 'process'])
    const files: RenderedGeneratorFile[] = parsedJson.files
      .filter((f): f is Record<string, unknown> => isRecord(f))
      .map((f) => ({
        path: String(f.path ?? '').trim(),
        content: maskSecrets(String(f.content ?? ''), [apiKey]),
        category: (allowedCategories.has(String(f.category))
          ? String(f.category)
          : 'ci') as RenderedGeneratorFile['category'],
        description: String(f.description ?? 'Gợi ý từ AI')
      }))
      .filter((f) => f.path.length > 0 && !isForbiddenSecretFilePath(f.path))

    const validation = validateGeneratedFiles(files)
    if (!validation.valid) {
      const details = validation.issues.map((i) => `${i.path}: ${i.message}`).join('; ')
      throw new BadRequestError(`AI output failed YAML/Dockerfile validation: ${details}`)
    }

    const notes = Array.isArray(parsedJson.notes)
      ? parsedJson.notes.filter((n): n is string => typeof n === 'string').slice(0, 10)
      : []

    return {
      files,
      notes,
      sentPayload
    }
  }
}

export default GeneratorAiService
