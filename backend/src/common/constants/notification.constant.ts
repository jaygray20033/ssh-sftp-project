export enum NotificationChannelType {
  TELEGRAM = 'telegram',
  WEBHOOK = 'webhook',
  EMAIL = 'email'
}

export const NOTIFICATION_CHANNEL_NAME_MAX_LENGTH = 100
export const NOTIFICATION_WEBHOOK_TIMEOUT_MS = 5_000
export const NOTIFICATION_MAX_RETRIES = 3
export const NOTIFICATION_SIGNATURE_HEADER = 'X-ShellDeck-Signature'
export const NOTIFICATION_TEST_RATE_LIMIT_PER_MIN = 10
