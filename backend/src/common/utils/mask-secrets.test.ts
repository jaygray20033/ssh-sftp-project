import { describe, expect, it } from 'vitest'

import { maskSecrets } from './mask-secrets'

describe('maskSecrets', () => {
  it('masks each listed secret value', () => {
    const log = 'token=abc123 url=https://x?pw=hunter2'
    expect(maskSecrets(log, ['abc123', 'hunter2'])).toBe('token=*** url=https://x?pw=***')
  })

  it('ignores empty, null and very short values', () => {
    const log = 'keep-me a b'
    expect(maskSecrets(log, ['', null, undefined, 'a', 'b'])).toBe(log)
  })

  it('masks the longest value first to avoid leftover fragments', () => {
    expect(maskSecrets('key: supersecret', ['secret', 'supersecret'])).toBe('key: ***')
  })

  it('masks every occurrence', () => {
    expect(maskSecrets('p p p', ['p'])).toBe('p p p') // below min length: untouched
    expect(maskSecrets('tok tok', ['tok'])).toBe('*** ***')
  })
})
