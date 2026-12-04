export enum AlertMetric {
  CPU = 'cpu',
  MEM = 'mem',
  DISK = 'disk',
  LOAD = 'load',
  DOWN = 'down'
}

export enum AlertOperator {
  GT = 'gt',
  GTE = 'gte',
  LT = 'lt',
  LTE = 'lte',
  EQ = 'eq'
}

export enum AlertState {
  FIRING = 'firing',
  RESOLVED = 'resolved'
}

export const ALERT_RULE_NAME_MAX_LENGTH = 100
export const ALERT_MAX_FOR_SECONDS = 86_400
export const ALERT_MAX_COOLDOWN_SEC = 604_800
export const ALERT_DEFAULT_COOLDOWN_SEC = 300
