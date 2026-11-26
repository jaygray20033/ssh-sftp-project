export const SALT_ROUNDS = 10
export const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000
export const RATE_LIMIT_MAX_REQUESTS_GLOBAL = 100
export const RATE_LIMIT_MAX_REQUESTS_AUTH = 5
export const RATE_LIMIT_MAX_REQUESTS_DEV = 10000

// Metrics retention job runs hourly, next to the session-log one (M01).
export const METRICS_RETENTION_JOB_INTERVAL_MS = 60 * 60 * 1000
