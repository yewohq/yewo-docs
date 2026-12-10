// Plain ESM, not TypeScript, so `node --test` can cover it without a compile
// step -- the same reason site.mjs is not TypeScript.

/**
 * A conservative filter, not a credential detector. It accepts some false
 * positives on purpose, and is not a guarantee that no credential or personal
 * detail ever gets through.
 *
 * Not a bare word list: "password", "secret" and "token" are real things to
 * search these docs for, so only a key-and-value shape is rejected.
 */
const SENSITIVE_PATTERNS = [
  /\S+@\S+\.\S+/,
  /(?:\d[\s().+-]*){7,}/,
  /\b(?:bearer|basic)\s+\S+/i,
  /\b(?:password|secret|token|api[_-]?key)\s*[:=]\s*\S+/i,
  /\/\/[^/\s]+:[^/\s]+@/,
  /\beyJ[A-Za-z0-9_-]{10,}/,
  /\b(?:sk|pk|rk|ghp|github_pat|phc|xox[baprs])[-_][A-Za-z0-9_-]{8,}/i,
  /\bAKIA[0-9A-Z]{16}\b/,
  /[A-Za-z0-9_+/=-]{32,}/,
]

export const MAX_QUERY_LENGTH = 100

/**
 * The query if it is safe to record, or null to record the search without its
 * text. Rejects rather than truncates: an unusually long documentation search
 * is more likely pasted logs, configuration or a credential than a question.
 */
export function sanitizeSearchQuery(raw) {
  const query = raw?.trim().replace(/\s+/g, ' ')

  if (!query || query.length < 2 || query.length > MAX_QUERY_LENGTH) {
    return null
  }

  if (SENSITIVE_PATTERNS.some((pattern) => pattern.test(query))) {
    return null
  }

  return query
}
