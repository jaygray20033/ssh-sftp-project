import { describe, expect, it, vi } from 'vitest'

vi.mock('@modules/hosts/host.repository', () => ({ default: {} }))
vi.mock('@modules/workflows/workflow.repository', () => ({ default: {} }))
vi.mock('@modules/workflows/workflow-run.repository', () => ({ default: {} }))
vi.mock('@modules/projects/project.repository', () => ({ default: {} }))
vi.mock('@modules/alerts/alert-rule.repository', () => ({ default: {} }))
vi.mock('@modules/http-monitors/http-monitor.repository', () => ({ default: {} }))
vi.mock('@modules/notifications/notification-channel.repository', () => ({ default: {} }))
vi.mock('@modules/deployments/deploy.runner', () => ({ default: {} }))
vi.mock('@modules/generator/github-pr.service', () => ({ default: {} }))
vi.mock('@modules/http-monitors/http-monitor.service', () => ({ default: {} }))
vi.mock('@modules/nginx/nginx.service', () => ({ default: {} }))
vi.mock('@modules/provision/provision.service', () => ({ default: {} }))

import { detectStack } from '@modules/generator/stack-detector'

import { CreateWorkflowBodySchema } from './dto/workflow.dto'
import { parseHostLayoutOutput } from './host-layout.inspector'
import { buildNginxSiteForWorkflow } from './workflow.orchestrator'

describe('Host Layout Convention Inspector & Split FE/BE Support', () => {
  it('detects split Backend (/storage/data/backend) and Frontend (/var/www) conventions from PM2 + Nginx + disk mounts', () => {
    const rawProbe = [
      'DF|/|47185920',
      'BASE|/storage/data/backend',
      'CHILD|/storage/data/backend|vcg-group',
      'CHILD|/storage/data/backend|jobviet-api',
      'CHILD|/storage/data/backend|lhcgroup-be',
      'BASE|/var/www',
      'CHILD|/var/www|vcg-group',
      'CHILD|/var/www|mp-dibee-fe',
      'CHILD|/var/www|html',
      'PM2|lhcgroup-be|/storage/data/backend/lhcgroup-be',
      'PM2|jobviet-api|/storage/data/backend/jobviet-api/current',
      'PM2|vcg-group-be|/storage/data/backend/vcg-group',
      'PM2|mp-dibee-fe|/var/www/mp-dibee-fe',
      'NGINX|/var/www/vcg-group/dist',
      'NGINX|/usr/share/nginx/html'
    ].join('\n')

    const layout = parseHostLayoutOutput('host-vps-1', rawProbe)

    expect(layout.isSplitFeBeConvention).toBe(true)
    expect(layout.recommendedBackendBase).toBe('/storage/data/backend')
    expect(layout.recommendedFrontendBase).toBe('/var/www')
    expect(layout.existingProjectPaths).toContain('/storage/data/backend/vcg-group')
    expect(layout.existingProjectPaths).toContain('/var/www/vcg-group')
    expect(layout.existingProjectPaths).not.toContain('/var/www/html')

    const beCand = layout.candidates.find((c) => c.path === '/storage/data/backend')
    expect(beCand?.role).toBe('backend')
    expect(beCand?.projectCount).toBe(3)
    expect(beCand?.freeGb).toBe(45)
  })

  it('generates unified Fullstack Nginx config serving FE static root and proxying /api + /socket.io to BE port', () => {
    const stack = detectStack({
      files: ['package.json', 'pnpm-workspace.yaml', 'apps/api/package.json', 'apps/web/package.json'],
      contents: {
        'package.json': JSON.stringify({ packageManager: 'pnpm@10' }),
        'apps/api/package.json': JSON.stringify({ dependencies: { '@nestjs/core': '^10.0.0' } }),
        'apps/web/package.json': JSON.stringify({
          dependencies: { react: '^18.0.0' },
          devDependencies: { vite: '^5.0.0' }
        })
      }
    })

    const conf = buildNginxSiteForWorkflow('cvc.example.com', '/storage/data/backend/cvc', stack, 3100, '/var/www/cvc')

    expect(conf).toContain('root /var/www/cvc/current;')
    expect(conf).toContain('location /api/ {')
    expect(conf).toContain('proxy_pass http://127.0.0.1:3100;')
    expect(conf).toContain('location /socket.io/ {')
    expect(conf).toContain('try_files $uri $uri/ /index.html;')
  })

  it('validates frontendDeployPath safety rules (blocks /root and blocks identical FE/BE paths)', () => {
    expect(
      CreateWorkflowBodySchema.safeParse({
        name: 'Root forbidden',
        hostId: '11111111-2222-4333-8444-555555555555',
        sourceType: 'upload',
        deployPath: '/storage/data/backend/app',
        frontendDeployPath: '/root/app-fe'
      }).success
    ).toBe(false)

    expect(
      CreateWorkflowBodySchema.safeParse({
        name: 'Duplicate FE/BE path',
        hostId: '11111111-2222-4333-8444-555555555555',
        sourceType: 'upload',
        deployPath: '/var/www/app',
        frontendDeployPath: '/var/www/app/'
      }).success
    ).toBe(false)

    expect(
      CreateWorkflowBodySchema.safeParse({
        name: 'Valid split FE/BE paths',
        hostId: '11111111-2222-4333-8444-555555555555',
        sourceType: 'upload',
        deployPath: '/storage/data/backend/cvc',
        frontendDeployPath: '/var/www/cvc'
      }).success
    ).toBe(true)
  })
})
