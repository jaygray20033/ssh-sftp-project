export interface ApiErrorBody {
  statusCode: number
  message: string
  path?: string
  timestamp?: string
}

export type UserRoleType = 'admin' | 'operator' | 'viewer'

export interface AuthUser {
  id: string
  username: string | null
  email: string
  fullName: string
  role: UserRoleType | 'user'
  googleId: string | null
  avatarUrl: string | null
  isTwoFactorEnabled: boolean
}

export interface AuthResponse {
  accessToken: string
  user: AuthUser
}

export interface RefreshResponse {
  accessToken: string
}

export interface TwoFactorRequired {
  requiresTwoFactor: true
  pendingToken: string
}

export interface TwoFactorSetup {
  otpauthUrl: string
  setUpToken: string
}

export interface RegisterRequest {
  username: string
  email: string
  password: string
  confirmPassword: string
  fullName: string
}

export interface LoginPasswordRequest {
  email: string
  password: string
}

export interface Login2FARequest {
  email?: string
  password?: string
  pendingToken: string
  code: string
}

export type LoginRequest = LoginPasswordRequest | Login2FARequest

export interface GoogleOAuthUrlResponse {
  url: string
}

export interface GoogleCallbackRequest {
  code: string
  state: string
}

export interface ForgotPasswordRequest {
  email: string
}

export interface ResetPasswordRequest {
  token: string
  password: string
  confirmPassword: string
}

export interface VerifyEmailRequest {
  token: string
}

export interface Confirm2FARequest {
  code: string
  setUpToken: string
}

export interface Disable2FARequest {
  code: string
}

export interface UpdateProfileRequest {
  username?: string
  fullName?: string
  avatarUrl?: string | null
}

export interface ChangePasswordRequest {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}

// ─── Hosts ───────────────────────────────────────────────────────────────────

export type AuthType = 'password' | 'private_key'

// In-memory TCP health of the SSH port, refreshed by a backend job (B09).
export type HostStatus = 'up' | 'down' | 'unknown'

// Secrets are never returned by the API: only the has* flags.
export interface Host {
  id: string
  name: string
  hostname: string
  port: number
  username: string
  authType: AuthType
  tags: string[]
  hasSecret: boolean
  hasPassphrase: boolean
  status: HostStatus
  lastCheckedAt: string | null
  // Opt-in asciicast recording (B11); recorded output may contain typed passwords.
  recordSessions: boolean
  hostKeyFingerprint: string | null
  lastConnectedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateHostRequest {
  name: string
  hostname: string
  port: number
  username: string
  authType: AuthType
  secret: string
  passphrase?: string
  tags?: string[]
  recordSessions?: boolean
}

// Omit `secret` to keep the stored one; `passphrase: null` removes it.
export type UpdateHostRequest = Partial<Omit<CreateHostRequest, 'passphrase'>> & { passphrase?: string | null }

export interface PaginatedHosts {
  entries: Host[]
  limit: number
  offset: number
  total_count?: number
}

export type SshErrorCode =
  'AUTH_FAILED' | 'TIMEOUT' | 'REFUSED' | 'HOST_KEY_CHANGED' | 'HOST_KEY_UNVERIFIED' | 'CONNECTION_FAILED'

// A failed test still comes back as HTTP 200 with ok: false.
export type TestHostResult =
  | { ok: true; fingerprint: string | null; latencyMs: number }
  | { ok: false; code: SshErrorCode; message: string; fingerprint?: string }

// ─── Sessions ────────────────────────────────────────────────────────────────

export interface SessionLog {
  id: string
  // null when the host was deleted after the session.
  hostId: string | null
  hostLabel: string
  startedAt: string
  endedAt: string | null
  clientIp: string
  closeReason: string | null
  // True when the host had recording enabled and an asciicast file exists.
  hasRecording: boolean
}

export interface PaginatedSessionLogs {
  entries: SessionLog[]
  limit: number
  offset: number
  total_count?: number
}

// ─── Terminal WebSocket ──────────────────────────────────────────────────────

export type TerminalHostKeyStatus = 'new' | 'changed'

export interface TerminalHostKeyPrompt {
  fingerprint: string
  status: TerminalHostKeyStatus
}

export type TerminalClientMessage =
  | { type: 'input'; data: string }
  | { type: 'resize'; cols: number; rows: number }
  | { type: 'hostkey_accept' }
  | { type: 'ping' }

export type TerminalServerMessage =
  | { type: 'hostkey'; fingerprint: string; status: TerminalHostKeyStatus }
  | { type: 'ready' }
  | { type: 'data'; data: string }
  | { type: 'error'; code: string; message: string }
  | { type: 'closed'; reason: string }
  | { type: 'pong' }

export type TerminalTabStatus = 'connecting' | 'open' | 'closed' | 'error'

// ─── Snippets ────────────────────────────────────────────────────────────────

// B10: a named shell command the user can type into a terminal tab.
export interface Snippet {
  id: string
  name: string
  command: string
  description: string | null
  createdAt: string
  updatedAt: string
}

export interface PaginatedSnippets {
  entries: Snippet[]
  limit: number
  offset: number
  total_count?: number
}

// ─── Metrics ─────────────────────────────────────────────────────────────────

export type MetricsRange = '1h' | '6h' | '24h' | '7d'

// One chart point; null values mean a bucket with no successful sample.
export interface MetricPoint {
  collectedAt: string
  cpuPercent: number | null
  memUsedMb: number | null
  memTotalMb: number | null
  diskUsedPercent: number | null
  load1: number | null
  load5: number | null
  load15: number | null
  uptimeSec: number | null
  netRxBytes: number | null
  netTxBytes: number | null
  ok: boolean
}

export interface HostMetricsSeries {
  hostId: string
  range: MetricsRange
  points: MetricPoint[]
  // Raw rows before down-sampling (useful to explain gaps).
  sampleCount: number
}

export interface LatestHostMetrics {
  hostId: string
  status: HostStatus
  lastCheckedAt: string | null
  metrics: MetricPoint | null
}

export interface MetricsOverviewHost {
  id: string
  name: string
  hostname: string
  port: number
  status: HostStatus
  lastCheckedAt: string | null
  metrics: MetricPoint | null
}

export interface MetricsOverview {
  summary: {
    total: number
    up: number
    down: number
    unknown: number
    topCpu: { hostId: string; name: string; value: number } | null
    topDisk: { hostId: string; name: string; value: number } | null
  }
  hosts: MetricsOverviewHost[]
}

// ─── SFTP ────────────────────────────────────────────────────────────────────

export type SftpEntryType = 'file' | 'directory' | 'symlink' | 'other'

export interface SftpEntry {
  name: string
  type: SftpEntryType
  size: number
  modifiedAt: string
  // Long format, e.g. drwxr-xr-x.
  permissions: string
  // Owner from the "ls -l" long format (may be empty).
  owner: string
}

// ─── Alerts (M05) ────────────────────────────────────────────────────────────

export type AlertMetric = 'cpu' | 'mem' | 'disk' | 'load' | 'down'
export type AlertOperator = 'gt' | 'gte' | 'lt' | 'lte' | 'eq'
export type AlertState = 'firing' | 'resolved'

export interface AlertRule {
  id: string
  name: string
  hostId: string | null
  metric: AlertMetric
  operator: AlertOperator
  threshold: number
  forSeconds: number
  cooldownSec: number
  enabled: boolean
  createdAt: string
  updatedAt: string
}

export interface CreateAlertRuleRequest {
  name?: string
  hostId?: string | null
  metric: AlertMetric
  operator: AlertOperator
  threshold: number
  forSeconds: number
  cooldownSec: number
  enabled?: boolean
}

export type UpdateAlertRuleRequest = Partial<CreateAlertRuleRequest>

export interface PaginatedAlertRules {
  entries: AlertRule[]
  limit: number
  offset: number
  total_count?: number
}

export interface AlertEvent {
  id: string
  ruleId: string | null
  hostId: string | null
  httpMonitorId?: string | null
  hostLabel: string
  metric: string
  state: AlertState
  value: number
  threshold: number
  startedAt: string
  resolvedAt: string | null
  createdAt: string
}

export interface PaginatedAlertEvents {
  entries: AlertEvent[]
  limit: number
  offset: number
  total_count?: number
}

// ─── Notification Channels (M06) ─────────────────────────────────────────────

export type NotificationChannelType = 'telegram' | 'webhook' | 'email'

export interface NotificationChannel {
  id: string
  name: string
  type: NotificationChannelType
  enabled: boolean
  hasBotToken: boolean
  hasSecret: boolean
  chatId: string | null
  webhookUrl: string | null
  emailTo: string | null
  createdAt: string
  updatedAt: string
}

export type CreateNotificationChannelRequest =
  | {
      name?: string
      type: 'telegram'
      config: { botToken: string; chatId: string }
      enabled?: boolean
    }
  | {
      name?: string
      type: 'webhook'
      config: { url: string; secret?: string }
      enabled?: boolean
    }
  | {
      name?: string
      type: 'email'
      config: { to: string }
      enabled?: boolean
    }

export interface UpdateNotificationChannelRequest {
  name?: string
  enabled?: boolean
  config?: {
    botToken?: string
    chatId?: string
    url?: string
    secret?: string | null
    to?: string
  }
}

// ─── Host System Inspector (M08) & Live Logs (M09) ───────────────────────────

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

export interface SystemSnapshot {
  collectedAt: string
  processes: ProcessInfo[]
  ports: ListeningPortInfo[]
  docker: {
    available: boolean
    containers: ContainerInfo[]
  }
}

export interface ServiceStatusInfo {
  unit: string
  status: string
  active: boolean
  available: boolean
}

export type LogSourceType = 'file' | 'journal'

export interface CreateLogTicketRequest {
  hostId: string
  source: LogSourceType
  target: string
  lines?: number
}

export type LogStreamServerMessage =
  | { type: 'ready'; target: string; source: LogSourceType }
  | { type: 'line'; data: string }
  | { type: 'throttled'; dropped: number }
  | { type: 'error'; code: string; message: string }
  | { type: 'closed'; reason: string }

// ─── Website HTTP & SSL Monitors (M10) ───────────────────────────────────────

export type HttpMonitorStatus = 'up' | 'down' | 'unknown'

export interface HttpMonitor {
  id: string
  name: string
  url: string
  intervalSec: number
  expectedStatus: number
  timeoutMs: number
  slowThresholdMs: number
  enabled: boolean
  lastStatus: HttpMonitorStatus
  statusCode: number | null
  responseMs: number | null
  sslExpiresAt: string | null
  sslDaysRemaining: number | null
  lastError: string | null
  lastCheckedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateHttpMonitorRequest {
  name?: string
  url: string
  intervalSec?: number
  expectedStatus?: number
  timeoutMs?: number
  slowThresholdMs?: number
  enabled?: boolean
}

export type UpdateHttpMonitorRequest = Partial<CreateHttpMonitorRequest>

// ─── Projects & Deployments (D01–D10) ────────────────────────────────────────

export type ProjectPreset = 'node-pm2' | 'docker-compose' | 'static-nginx' | 'nextjs' | 'php-laravel'
export type DeploymentStatus = 'queued' | 'running' | 'success' | 'failed' | 'cancelled' | 'rolled_back'
export type DeploymentTrigger = 'manual' | 'webhook'
export type DeploymentStepStatus = 'pending' | 'running' | 'success' | 'failed' | 'skipped' | 'cancelled'

export interface PresetDefinition {
  id: ProjectPreset
  name: string
  description: string
  defaultBranch: string
  installCommand: string
  buildCommand: string
  startCommand: string
  steps: string[]
}

export interface DeploymentStep {
  id?: string
  name: string
  status: DeploymentStepStatus
  exitCode: number | null
  durationMs: number | null
  order: number
}

export interface Deployment {
  id: string
  projectId: string
  status: DeploymentStatus
  commitSha: string | null
  releaseName: string | null
  isRollback: boolean
  triggeredBy: DeploymentTrigger
  startedAt: string
  finishedAt: string | null
  durationMs: number | null
  logExcerpt?: string | null
  steps?: DeploymentStep[]
}

export interface PaginatedDeployments {
  entries: Deployment[]
  limit: number
  offset: number
  total_count?: number
}

export interface Project {
  id: string
  name: string
  hostId: string
  repoUrl: string
  branch: string
  deployPath: string
  preset: ProjectPreset
  installCommand: string
  buildCommand: string
  startCommand: string
  healthCheckUrl: string | null
  healthCheckRetries: number
  autoRollback: boolean
  keepReleases: number
  hasEnv: boolean
  envKeys: string[]
  hasWebhookSecret: boolean
  deployKeyPublic: string | null
  currentRelease: string | null
  latestDeployment: {
    id: string
    status: DeploymentStatus
    commitSha: string | null
    releaseName: string | null
    isRollback: boolean
    triggeredBy: DeploymentTrigger
    startedAt: string
    finishedAt: string | null
  } | null
  createdAt: string
  updatedAt: string
}

export interface PaginatedProjects {
  entries: Project[]
  limit: number
  offset: number
  total_count?: number
}

export interface CreateProjectRequest {
  name: string
  hostId: string
  repoUrl: string
  branch?: string
  deployPath: string
  preset: ProjectPreset
  installCommand?: string
  buildCommand?: string
  startCommand?: string
  healthCheckUrl?: string | null
  healthCheckRetries?: number
  autoRollback?: boolean
  keepReleases?: number
  webhookSecret?: string
  env?: Record<string, string>
}

export interface UpdateProjectRequest {
  name?: string
  hostId?: string
  repoUrl?: string
  branch?: string
  deployPath?: string
  preset?: ProjectPreset
  installCommand?: string
  buildCommand?: string
  startCommand?: string
  healthCheckUrl?: string | null
  healthCheckRetries?: number
  autoRollback?: boolean
  keepReleases?: number
  webhookSecret?: string | null
  env?: Record<string, string | null>
}

export type CheckRepoAccessResult =
  { ok: true; branchFound: boolean; commitSha: string | null } | { ok: false; code: string; message: string }

export type DeployWsFrame =
  | {
      type: 'step'
      step: {
        name: string
        status: DeploymentStepStatus
        order: number
        exitCode: number | null
        durationMs: number | null
      }
    }
  | { type: 'log'; step: string; data: string; timestamp: string }
  | { type: 'replay'; frames: DeployWsFrame[]; logExcerpt?: string }
  | { type: 'done'; status: DeploymentStatus }
  | { type: 'error'; code: string; message: string }

// ─── CI/CD Generator (C01–C08) ───────────────────────────────────────────────

export type StackLanguage = 'typescript' | 'javascript' | 'php' | 'python' | 'static' | 'unknown'
export type StackFramework =
  | 'express'
  | 'nestjs'
  | 'nextjs'
  | 'vite-react'
  | 'node'
  | 'laravel'
  | 'php'
  | 'fastapi'
  | 'django'
  | 'flask'
  | 'python'
  | 'static'
  | 'unknown'
export type PackageManager = 'pnpm' | 'yarn' | 'npm' | 'composer' | 'pip' | 'none'
export type CiProvider = 'github' | 'gitlab'
export type DeployTarget = 'ssh' | 'shelldeck-webhook'
export type AiProvider = 'openai' | 'gemini'
export type GeneratedFileCategory = 'ci' | 'cd' | 'docker' | 'infra' | 'process'

export interface EditableStackConfig {
  language: StackLanguage
  framework: StackFramework
  packageManager: PackageManager
  nodeVersion: string
  phpVersion: string
  pythonVersion: string
  installCommand: string | null
  buildCommand: string | null
  testCommand: string | null
  lintCommand: string | null
  startCommand: string | null
  appPort: number
  buildOutputDir: string | null
  hasDocker: boolean
  hasDockerCompose: boolean
}

export interface DetectedStack extends EditableStackConfig {
  runtimeVersion: string | null
  hasTypeScript: boolean
  detectedFrom: string[]
}

export interface DetectStackResponse {
  stack: DetectedStack
  source: 'manual' | 'project'
  inspectedPath?: string
  projectSummary?: {
    id: string
    name: string
    repoUrl: string
    branch: string
    deployPath: string
    hasWebhookSecret: boolean
  }
}

export interface GeneratorOptions {
  provider: CiProvider
  deployTarget: DeployTarget
  branch: string
  nodeVersion?: string
  enableCache: boolean
  enableTests: boolean
  enableLint: boolean
  includeDockerfile: boolean
  includeDockerCompose: boolean
  includeNginx: boolean
  includePm2: boolean
  domain: string
  deployPath: string
  appName?: string
  projectId?: string
}

export interface RenderedGeneratorFile {
  path: string
  content: string
  category: GeneratedFileCategory
  description: string
}

export interface RequiredCiSecret {
  name: string
  description: string
  placeholder: string
}

export interface WebhookSetupGuide {
  webhookEndpointTemplate: string
  steps: string[]
}

export interface GeneratorPreviewResult {
  files: RenderedGeneratorFile[]
  requiredSecrets: RequiredCiSecret[]
  webhookGuide: WebhookSetupGuide | null
}

export interface GitHubConnectionStatus {
  configured: boolean
  connected: boolean
  username: string | null
  scopes: string | null
  connectedAt: string | null
}

export interface GitHubFileConflict {
  path: string
  existingContent: string
  proposedContent: string
  diff: string
}

export interface GitHubConflictCheckResult {
  repo: string
  baseBranch: string
  conflicts: GitHubFileConflict[]
}

export interface GitHubPullRequestResult {
  prUrl: string
  prNumber: number
  branchName: string
  baseBranch: string
  committedFiles: string[]
  skippedFiles: string[]
}

export interface AiSettingsView {
  enabled: boolean
  provider: AiProvider
  model: string
  hasApiKey: boolean
}

export interface AiSuggestionResult {
  files: RenderedGeneratorFile[]
  notes: string[]
  sentPayload: Record<string, unknown>
}

// ─── Extensions: Multi-host Snippets, Audit/Roles, Nginx, Cron, Provision (X01–X05) ──

export interface HostSnippetRunResult {
  hostId: string
  hostName: string
  hostname: string
  ok: boolean
  exitCode: number | null
  timedOut: boolean
  durationMs: number
  stdout: string
  stderr: string
}

export interface MultiHostSnippetRunResponse {
  snippetId: string
  snippetName: string
  command: string
  timeoutSec: number
  results: HostSnippetRunResult[]
}

export interface AuditLogEntry {
  id: string
  userId: string | null
  actorEmail: string | null
  action: string
  targetType: string
  targetId: string | null
  targetLabel: string | null
  metadata: Record<string, unknown> | null
  ipAddress: string | null
  createdAt: string
}

export interface PaginatedAuditLogs {
  entries: AuditLogEntry[]
  limit: number
  offset: number
  total_count?: number
}

export interface PaginatedUsers {
  entries: AuthUser[]
  limit: number
  offset: number
  total_count?: number
}

export type NginxLocation = 'conf.d' | 'sites-available'

export interface NginxSiteSummary {
  location: NginxLocation
  name: string
  enabled: boolean
}

export interface NginxOverviewResponse {
  installed: boolean
  active: boolean
  certbotInstalled: boolean
  sites: NginxSiteSummary[]
}

export interface NginxApplyResult {
  applied: boolean
  rolledBack: boolean
  testOutput: string
}

export interface CertbotRunResult {
  ok: boolean
  exitCode: number | null
  dryRun: boolean
  output: string
}

export interface CronJobItem {
  id: string
  expression: string
  command: string
  label: string | null
  enabled: boolean
}

export interface ProvisionPreflightReport {
  ready: boolean
  osId: string
  osPrettyName: string
  packageFamily: 'apt' | 'apk' | 'dnf' | 'unknown'
  hasRootOrSudo: boolean
  diskFreeMb: number
  sshPort: number
  installed: {
    docker: boolean
    dockerCompose: boolean
    nginx: boolean
    ufw: boolean
    certbot: boolean
  }
  warnings: string[]
}

export interface ProvisionStepResult {
  id: string
  title: string
  status: 'success' | 'skipped' | 'failed' | 'dry_run'
  exitCode: number | null
  durationMs: number
  commandPreview: string
  output: string
}

export interface ProvisionRunResponse {
  dryRun: boolean
  ok: boolean
  preflight: ProvisionPreflightReport
  steps: ProvisionStepResult[]
}

// ─── End-to-End Workflow Automation ──────────────────────────────────────────

export type WorkflowSourceType = 'git' | 'upload'
export type WorkflowRunStatus = 'idle' | 'running' | 'success' | 'failed'
export type WorkflowStageStatus = 'pending' | 'running' | 'success' | 'skipped' | 'failed'

export interface WorkflowStageSnapshot {
  key: string
  title: string
  status: WorkflowStageStatus
  durationMs: number | null
  summary: string | null
  error?: string | null
}

export interface WorkflowView {
  id: string
  name: string
  hostId: string
  projectId: string | null
  httpMonitorId: string | null
  sourceType: WorkflowSourceType
  repoUrl: string | null
  branch: string
  deployPath: string
  frontendDeployPath: string | null
  domain: string | null
  appPort: number | null
  hasEnv: boolean
  envKeys: string[]
  enableProvision: boolean
  enableStackDetection: boolean
  enableCicdGenerator: boolean
  openGithubPr: boolean
  enableDeploy: boolean
  enableNginxProxy: boolean
  enableSslCertbot: boolean
  certbotEmail: string | null
  enableMonitoring: boolean
  notifyOnFinish: boolean
  hasUploadedArchive: boolean
  lastRunStatus: WorkflowRunStatus
  lastRunAt: string | null
  createdAt: string
  updatedAt: string
}

export interface WorkflowRunView {
  id: string
  workflowId: string
  deploymentId: string | null
  status: 'running' | 'success' | 'failed'
  triggeredBy: 'manual' | 'upload' | 'rerun'
  detectedStack: DetectedStack | null
  generatedCicd: GeneratorPreviewResult | null
  prUrl: string | null
  steps: WorkflowStageSnapshot[]
  startedAt: string
  finishedAt: string | null
}

export interface CreateWorkflowRequest {
  name: string
  hostId: string
  sourceType: WorkflowSourceType
  repoUrl?: string | null
  branch?: string
  deployPath: string
  frontendDeployPath?: string | null
  domain?: string | null
  appPort?: number | null
  env?: Record<string, string>
  enableProvision?: boolean
  enableStackDetection?: boolean
  enableCicdGenerator?: boolean
  openGithubPr?: boolean
  enableDeploy?: boolean
  enableNginxProxy?: boolean
  enableSslCertbot?: boolean
  certbotEmail?: string | null
  enableMonitoring?: boolean
  notifyOnFinish?: boolean
  autoRunNow?: boolean
}

export interface HostBaseDirCandidate {
  path: string
  role: 'backend' | 'frontend' | 'mixed'
  projectCount: number
  sampleProjects: string[]
  mountPoint: string
  freeGb: number | null
}

export interface HostLayoutInspection {
  hostId: string
  recommendedBackendBase: string
  recommendedFrontendBase: string
  isSplitFeBeConvention: boolean
  candidates: HostBaseDirCandidate[]
  existingProjectPaths: string[]
  detectedSummary: string
}
