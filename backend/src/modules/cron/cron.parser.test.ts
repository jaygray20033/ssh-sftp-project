import { describe, expect, it } from 'vitest'

import { parseCrontabDocument, serializeCrontabDocument, validateCronExpression } from './cron.parser'

describe('Crontab expression validation & round-trip parser (X04)', () => {
  it('accepts valid 5-field cron expressions and nicknames, and rejects out-of-range expressions', () => {
    expect(validateCronExpression('*/5 * * * *').valid).toBe(true)
    expect(validateCronExpression('0 2 * * 1-5').valid).toBe(true)
    expect(validateCronExpression('15,45 8-18/2 1 1,6 0').valid).toBe(true)
    expect(validateCronExpression('@daily').valid).toBe(true)
    expect(validateCronExpression('@reboot').valid).toBe(true)

    // Invalid: minute 65, hour 25, wrong field count, shell injection newline
    expect(validateCronExpression('65 * * * *').valid).toBe(false)
    expect(validateCronExpression('0 25 * * *').valid).toBe(false)
    expect(validateCronExpression('0 10-5 * * *').valid).toBe(false)
    expect(validateCronExpression('* * * *').valid).toBe(false)
    expect(validateCronExpression('@invalid').valid).toBe(false)
    expect(validateCronExpression('0 * * * *\nrm -rf /').valid).toBe(false)
  })

  it('parses and serializes crontab preserving env vars, comments, labels, and disabled jobs', () => {
    const sample = [
      'SHELL=/bin/bash',
      '# User custom note',
      '# SHELLDECK_LABEL: Nightly DB backup',
      '0 3 * * * /usr/local/bin/backup.sh',
      '# SHELLDECK_LABEL: Paused cleanup',
      '# SHELLDECK_DISABLED: */15 * * * * /usr/local/bin/cleanup.sh'
    ].join('\n')

    const parsed = parseCrontabDocument(sample)
    expect(parsed.jobs).toEqual([
      {
        id: 'job-1',
        expression: '0 3 * * *',
        command: '/usr/local/bin/backup.sh',
        label: 'Nightly DB backup',
        enabled: true
      },
      {
        id: 'job-2',
        expression: '*/15 * * * *',
        command: '/usr/local/bin/cleanup.sh',
        label: 'Paused cleanup',
        enabled: false
      }
    ])

    const roundTrip = serializeCrontabDocument(parsed)
    expect(roundTrip).toBe(`${sample}\n`)
  })
})
