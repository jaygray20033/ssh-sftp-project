import { describe, expect, it } from 'vitest'

import { shellQuote } from './shell-quote'

describe('shellQuote', () => {
  it('wraps plain values in single quotes', () => {
    expect(shellQuote('hello')).toBe(`'hello'`)
  })

  it('escapes embedded single quotes', () => {
    expect(shellQuote("it's")).toBe(`'it'\\''s'`)
  })

  it('keeps spaces as one argument', () => {
    expect(shellQuote('rm -rf /')).toBe(`'rm -rf /'`)
  })

  it('leaves shell metacharacters inert', () => {
    // Even ; | & $ and backticks must survive as literal text.
    const quoted = shellQuote('a; b | c & d$(e) `f`')
    expect(quoted).toBe(`'a; b | c & d$(e) ` + '`f`' + `'`)
  })

  it('preserves newlines inside the argument', () => {
    const quoted = shellQuote('line1\nline2')
    expect(quoted).toBe(`'line1\nline2'`)
  })

  it('handles unicode and empty strings', () => {
    expect(shellQuote('três ★ 日本語')).toBe(`'três ★ 日本語'`)
    expect(shellQuote('')).toBe(`''`)
  })
})
