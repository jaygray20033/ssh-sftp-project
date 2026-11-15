/** Replace every occurrence of known secret values with `***`. */
export const maskSecrets = (text: string, secrets: Array<string | null | undefined>): string => {
  let out = text
  // Longest first so overlapping values do not leave fragments behind.
  const values = [...secrets]
    .filter((s): s is string => Boolean(s && s.length >= 3))
    .sort((a, b) => b.length - a.length)
  for (const secret of values) out = out.replaceAll(secret, '***')
  return out
}
