import { ProjectPreset } from '@common/constants/deploy.constant'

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

export const PROJECT_PRESETS: readonly PresetDefinition[] = [
  {
    id: ProjectPreset.NODE_PM2,
    name: 'Node.js (PM2)',
    description: 'Ứng dụng Node.js / Express / NestJS quản lý tiến trình bằng PM2',
    defaultBranch: 'main',
    installCommand: 'pnpm install --frozen-lockfile || npm ci',
    buildCommand: 'pnpm run build --if-present || npm run build --if-present',
    startCommand: 'pm2 startOrReload ecosystem.config.js || pm2 restart app || pm2 start dist/index.js --name app',
    steps: ['clone', 'shared', 'install', 'build', 'release', 'restart', 'health_check']
  },
  {
    id: ProjectPreset.DOCKER_COMPOSE,
    name: 'Docker Compose',
    description: 'Triển khai container bằng docker compose build & up -d',
    defaultBranch: 'main',
    installCommand: '',
    buildCommand: 'docker compose build',
    startCommand: 'docker compose up -d --remove-orphans',
    steps: ['clone', 'shared', 'build', 'release', 'restart', 'health_check']
  },
  {
    id: ProjectPreset.STATIC_NGINX,
    name: 'Static Web / SPA (Nginx)',
    description: 'Build Vite / React / Vue tĩnh xuất ra thư mục release cho Nginx phục vụ qua symlink current',
    defaultBranch: 'main',
    installCommand: 'pnpm install --frozen-lockfile || npm ci',
    buildCommand: 'pnpm run build || npm run build',
    startCommand: 'echo "Static release activated in current/"',
    steps: ['clone', 'shared', 'install', 'build', 'release', 'restart', 'health_check']
  },
  {
    id: ProjectPreset.NEXTJS,
    name: 'Next.js (PM2)',
    description: 'Ứng dụng Next.js SSR/ISR build production và khởi chạy qua PM2',
    defaultBranch: 'main',
    installCommand: 'pnpm install --frozen-lockfile || npm ci',
    buildCommand: 'pnpm run build || npm run build',
    startCommand: 'pm2 restart next-app || pm2 start npm --name next-app -- start',
    steps: ['clone', 'shared', 'install', 'build', 'release', 'restart', 'health_check']
  },
  {
    id: ProjectPreset.PHP_LARAVEL,
    name: 'PHP Laravel',
    description: 'Ứng dụng Laravel cài đặt Composer, cache cấu hình/route/view và khởi động lại queue worker',
    defaultBranch: 'main',
    installCommand: 'composer install --no-dev --optimize-autoloader --no-interaction',
    buildCommand: 'php artisan config:cache && php artisan route:cache && php artisan view:cache',
    startCommand: 'php artisan queue:restart || true',
    steps: ['clone', 'shared', 'install', 'build', 'release', 'restart', 'health_check']
  }
] as const

export const getPresetDefinition = (preset: ProjectPreset): PresetDefinition => {
  const found = PROJECT_PRESETS.find((item) => item.id === preset)
  if (!found) throw new Error(`Unknown project preset: ${preset}`)
  return found
}
