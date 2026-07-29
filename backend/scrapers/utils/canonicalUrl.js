const TRACKING_PARAMS = new Set([
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id',
  'fbclid', 'gclid', 'gclsrc', 'msclkid', 'mc_cid', 'mc_eid', 'ref', 'referrer', 'source'
]);

/**
 * Resolves a possibly-relative URL against a base, allowing only http/https
 * and rejecting dangerous protocols (javascript:, data:, etc).
 */
export function safeUrl(value, baseUrl) {
  if (!value) return null;
  try {
    const url = new URL(String(value), baseUrl);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * Produces a de-duplication key for an application URL: lower-cased host,
 * tracking parameters stripped, trailing slash removed, no fragment.
 */
export function canonicalizeUrl(value, baseUrl) {
  const resolved = safeUrl(value, baseUrl);
  if (!resolved) return null;
  const url = new URL(resolved);
  url.hostname = url.hostname.toLowerCase();
  const sortedParams = [...url.searchParams.entries()]
    .filter(([key]) => !TRACKING_PARAMS.has(key.toLowerCase()))
    .sort(([a], [b]) => a.localeCompare(b));
  url.search = '';
  for (const [key, val] of sortedParams) url.searchParams.append(key, val);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  return `${url.protocol}//${url.hostname}${path}${url.search}`;
}
