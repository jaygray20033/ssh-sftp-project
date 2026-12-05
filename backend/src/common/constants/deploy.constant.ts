export enum ProjectPreset {
  NODE_PM2 = 'node-pm2',
  DOCKER_COMPOSE = 'docker-compose',
  STATIC_NGINX = 'static-nginx',
  NEXTJS = 'nextjs',
  PHP_LARAVEL = 'php-laravel'
}

export enum DeploymentStatus {
  QUEUED = 'queued',
  RUNNING = 'running',
  SUCCESS = 'success',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
  ROLLED_BACK = 'rolled_back'
}

export enum DeploymentTrigger {
  MANUAL = 'manual',
  WEBHOOK = 'webhook'
}

export enum DeploymentStepStatus {
  PENDING = 'pending',
  RUNNING = 'running',
  SUCCESS = 'success',
  FAILED = 'failed',
  SKIPPED = 'skipped',
  CANCELLED = 'cancelled'
}

export const PROJECT_NAME_MAX_LENGTH = 100
export const PROJECT_COMMAND_MAX_LENGTH = 1000
export const DEPLOY_LOG_EXCERPT_MAX_BYTES = 200 * 1024
export const DEPLOY_WEBHOOK_RATE_LIMIT_PER_MIN = 30
