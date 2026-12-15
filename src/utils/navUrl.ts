/**
 * Validates cross-edition navigation URLs from build-time env vars
 * (`VITE_STANDARD_URL`, `VITE_OIE_URL`) so only safe http(s) or relative
 * destinations can ever be rendered into `href` attributes.
 */
export function sanitizeExternalNavUrl(
  raw: string | undefined,
  fallback: string
): string | null {
  const safeFallback = fallback || null;
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return safeFallback;
  const lower = trimmed.toLowerCase();
  if (lower === 'none' || lower === 'off') return null;
  if (trimmed.startsWith('//')) return safeFallback;
  if (trimmed.startsWith('/') || trimmed.startsWith('./') || trimmed.startsWith('../')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return safeFallback;
  } catch {
    return safeFallback;
  }
}
