import { z } from 'zod/v4'

const serverEnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  CLIENT_URL: z.url(),
  CLIENT_ORIGINS: z
    .string()
    .transform((val) =>
      val
        .split(',')
        .map((url) => url.trim())
        .filter(Boolean)
    )
    .refine(
      (urls) => urls.length > 0 && urls.every((url) => z.url().safeParse(url).success),
      'Each CLIENT_ORIGINS must be a valid URL'
    ),
  // Number of reverse proxies in front of the API (0 in dev, 1 behind nginx).
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  // Refresh-token cookie `Secure` flag. Defaults to true in production; set false only for plain-HTTP testing.
  COOKIE_SECURE: z.stringbool().optional(),
  ENABLE_DOCS: z.stringbool().default(true)
})

const databaseEnvSchema = z.object({
  DATABASE_URL: z.url(),
  // Enable TLS to PostgreSQL (managed databases). Leave false for the bundled docker compose database.
  DATABASE_SSL: z.stringbool().default(false),
  // Run pending migrations on API start-up (used by docker compose).
  AUTO_MIGRATE: z.stringbool().default(false)
})

const securityEnvSchema = z.object({
  // base64 of exactly 32 random bytes:  openssl rand -base64 32
  ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, 'base64').length === 32, 'ENCRYPTION_KEY must be base64 of exactly 32 bytes'),
  // Block loopback/private/link-local targets unless explicitly enabled (e.g. LAN self-hosting or dev).
  ALLOW_PRIVATE_HOSTS: z.stringbool().default(false),
  // Optional comma-separated allowlist of hostnames/IPs. Leave empty to allow any permitted host.
  ALLOWED_HOSTS: z
    .string()
    .default('')
    .transform((val) =>
      val
        .split(',')
        .map((h) => h.trim().toLowerCase())
        .filter(Boolean)
    ),
  // Maximum upload size for SFTP in megabytes.
  SFTP_MAX_UPLOAD_MB: z.coerce.number().int().positive().max(1024).default(100)
})

// SSRF guard for SSH targets (see src/common/utils/network-guard.ts).
const networkEnvSchema = z.object({
  // Set true when self-hosting inside a LAN: allows private/loopback SSH targets.
  ALLOW_PRIVATE_HOSTS: z.stringbool().default(false),
  // Comma-separated hostnames. When set, ONLY these hosts may be connected to.
  ALLOWED_HOSTS: z
    .string()
    .default('')
    .transform((val) =>
      val
        .split(',')
        .map((host) => host.trim())
        .filter(Boolean)
    )
})

const authEnvSchema = z.object({
  JWT_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  REFRESH_TOKEN_HASH_SECRET: z.string().min(32),
  AUTH_TOKEN_HASH_SECRET: z.string().min(32),
  JWT_ACCESS_EXPIRES_IN: z.coerce
    .number()
    .int()
    .positive()
    .default(15 * 60),
  JWT_REFRESH_EXPIRES_IN: z.coerce
    .number()
    .int()
    .positive()
    .default(7 * 24 * 60 * 60),
  MAX_SESSION_LIFETIME_IN: z.coerce
    .number()
    .int()
    .positive()
    .default(30 * 24 * 60 * 60)
})

// Google sign-in is optional: leave empty to disable.
const googleEnvSchema = z.object({
  GOOGLE_CLIENT_ID: z.string().default(''),
  GOOGLE_CLIENT_SECRET: z.string().default(''),
  GOOGLE_CALLBACK_URL: z.url().default('http://localhost:8080/api/v1/auth/google/callback')
})

const emailEnvSchema = z.object({
  EMAIL_PROVIDER: z.enum(['nodemailer', 'resend']).default('nodemailer'),
  MAIL_FROM: z.email().default('noreply@example.com'),
  MAIL_FROM_NAME: z.string().default(''),
  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  RESEND_API_KEY: z.string().default('')
})

const appEnvSchema = z.object({
  APP_NAME: z.string().min(1).default('ShellDeck'),
  VERIFY_EMAIL_EXPIRE_MINUTES: z.coerce.number().int().positive().default(10),
  RESET_PASSWORD_EXPIRE_MINUTES: z.coerce.number().int().positive().default(5)
})

const terminalEnvSchema = z.object({
  MAX_SESSIONS_PER_USER: z.coerce.number().int().positive().default(5),
  SESSION_IDLE_TIMEOUT_MIN: z.coerce.number().int().positive().default(30)
})

const hostEnvSchema = z.object({
  // Background TCP check cycle for every host (B09).
  HOST_HEALTH_CHECK_INTERVAL_SEC: z.coerce.number().int().positive().default(60)
})

const recordingEnvSchema = z.object({
  // Where asciicast v2 recordings (B11) are stored.
  RECORDINGS_DIR: z.string().min(1).default('recordings'),
  // Stop writing a recording once it grows beyond this size.
  RECORDING_MAX_SIZE_MB: z.coerce.number().int().positive().default(20),
  // Recording files older than this are deleted by the retention job.
  RECORDING_RETENTION_DAYS: z.coerce.number().int().positive().default(7)
})

const sftpEnvSchema = z.object({
  // Max upload size for SFTP transfers.
  SFTP_MAX_UPLOAD_MB: z.coerce.number().int().positive().default(100)
})

const metricsEnvSchema = z.object({
  // Agent-less SSH metrics collection (M01/M02). Turn off with false.
  METRICS_ENABLED: z.stringbool().default(true),
  // Seconds between collection cycles; short intervals hammer every host.
  METRICS_INTERVAL_SEC: z.coerce.number().int().positive().min(15).default(60),
  // Samples older than this are deleted by the hourly retention job.
  METRICS_RETENTION_DAYS: z.coerce.number().int().positive().default(14)
})

const sessionEnvSchema = z.object({
  // Audit logs older than this are deleted by the retention job.
  SESSION_LOG_RETENTION_DAYS: z.coerce.number().int().positive().default(90)
})

const pluginEnvSchema = z.object({
  // Folder scanned at start-up for plugin sub-folders holding a shelldeck-plugin.json.
  // Plugins are plain JavaScript running inside this process: only install trusted ones.
  PLUGINS_DIR: z.string().min(1).default('plugins')
})

const envSchema = z.object({
  ...serverEnvSchema.shape,
  ...databaseEnvSchema.shape,
  ...securityEnvSchema.shape,
  ...networkEnvSchema.shape,
  ...authEnvSchema.shape,
  ...googleEnvSchema.shape,
  ...emailEnvSchema.shape,
  ...appEnvSchema.shape,
  ...terminalEnvSchema.shape,
  ...hostEnvSchema.shape,
  ...metricsEnvSchema.shape,
  ...recordingEnvSchema.shape,
  ...sftpEnvSchema.shape,
  ...sessionEnvSchema.shape,
  ...pluginEnvSchema.shape
})

type ParsedEnv = z.infer<typeof envSchema>
export type EnvSchema = Omit<ParsedEnv, 'COOKIE_SECURE'> & { COOKIE_SECURE: boolean }

const validateEnv = (): EnvSchema => {
  const result = envSchema.safeParse(process.env)

  if (!result.success) {
    console.error('Invalid environment variables:')
    console.error(z.prettifyError(result.error))
    process.exit(1)
  }

  return { ...result.data, COOKIE_SECURE: result.data.COOKIE_SECURE ?? result.data.NODE_ENV === 'production' }
}

const env: EnvSchema = validateEnv()

export default env
