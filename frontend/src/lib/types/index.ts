export interface ApiErrorBody {
  statusCode: number
  message: string
  path?: string
  timestamp?: string
}

export interface AuthUser {
  id: string
  username: string | null
  email: string
  fullName: string
  role: 'user' | 'admin'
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
