export const WORKFLOW_SOURCE_TYPES = ['git', 'upload'] as const
export type WorkflowSourceType = (typeof WORKFLOW_SOURCE_TYPES)[number]

export const WORKFLOW_RUN_STATUSES = ['idle', 'running', 'success', 'failed'] as const
export type WorkflowRunStatus = (typeof WORKFLOW_RUN_STATUSES)[number]

export const WORKFLOW_STAGE_KEYS = [
  'source_prepare',
  'provision_check',
  'detect_stack',
  'generate_cicd',
  'deploy_release',
  'configure_nginx',
  'setup_monitoring',
  'notify_summary'
] as const
export type WorkflowStageKey = (typeof WORKFLOW_STAGE_KEYS)[number]

export const WORKFLOW_STAGE_STATUSES = ['pending', 'running', 'success', 'skipped', 'failed'] as const
export type WorkflowStageStatus = (typeof WORKFLOW_STAGE_STATUSES)[number]
