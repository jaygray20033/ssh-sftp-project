export const AUDIT_ACTIONS = [
  'deploy.trigger',
  'deploy.rollback',
  'deploy.cancel',
  'project.create',
  'project.update_env',
  'project.delete',
  'snippet.multi_exec',
  'notification_channel.create',
  'notification_channel.update',
  'notification_channel.delete',
  'nginx.apply',
  'nginx.certbot_issue',
  'nginx.certbot_renew',
  'cron.create',
  'cron.update',
  'cron.delete',
  'server.provision',
  'user.role_change',
  'workflow.create',
  'workflow.run',
  'workflow.delete'
] as const

export type AuditAction = (typeof AUDIT_ACTIONS)[number]

export const AUDIT_TARGET_TYPES = [
  'project',
  'deployment',
  'snippet',
  'host',
  'notification_channel',
  'user',
  'workflow'
] as const

export type AuditTargetType = (typeof AUDIT_TARGET_TYPES)[number]
