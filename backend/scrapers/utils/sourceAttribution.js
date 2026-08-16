import { canonicalizeUrl, safeUrl } from './canonicalUrl.js';

/**
 * Canonical-source priority. The same opening reaches us from several places; the
 * employer's own careers page is the destination a student should actually apply
 * through, so it outranks the ATS, which outranks a portal, which outranks an
 * aggregator. Lower rank number wins.
 */
export const SOURCE_RANK = {
  company_careers: 0,
  greenhouse: 1,
  lever: 1,
  ashby: 1,
  smartrecruiters: 1,
  public_api: 2,
  rss: 2,
  public_board: 2,
  internshala: 3,
  linkedin_api: 4,
  indeed_api: 4
};

export const rankOf = type => SOURCE_RANK[type] ?? 5;

/** True when `candidateType` is a strictly better canonical source than `currentType`. */
export function isMoreCanonical(candidateType, currentType) {
  return rankOf(candidateType) < rankOf(currentType);
}

/**
 * Some ATS boards publish an `absolute_url` that points back at the employer's own
 * careers domain (Stripe's Greenhouse board links to stripe.com/jobs, for example).
 * That employer URL is the better canonical destination, so prefer it over the
 * generic ATS-hosted apply page when the two differ.
 */
export function pickCanonicalApplicationUrl({ employerUrl, atsUrl, baseUrl }) {
  const employer = safeUrl(employerUrl, baseUrl);
  const ats = safeUrl(atsUrl, baseUrl);
  if (!employer) return ats;
  if (!ats) return employer;
  const atsHosts = ['greenhouse.io', 'lever.co', 'ashbyhq.com', 'smartrecruiters.com', 'myworkdayjobs.com'];
  const employerHost = new URL(employer).hostname.toLowerCase();
  const employerIsAtsHosted = atsHosts.some(host => employerHost === host || employerHost.endsWith(`.${host}`));
  return employerIsAtsHosted ? ats : employer;
}

/**
 * Merges a newly-seen source entry into an existing internship's `sources` array,
 * de-duplicating on canonical URL. Mutates and returns the array, kept sorted so the
 * most canonical source is first. Never drops an existing attribution.
 */
export function mergeSourceAttribution(existingSources, entry) {
  const sources = Array.isArray(existingSources) ? [...existingSources] : [];

  // Identity is the source itself, not the URL. Two different sources routinely
  // resolve to the same application URL - a company careers page and the ATS behind
  // it, for instance - and collapsing those on URL would erase the fact that the
  // opening was seen in both places, which is exactly what this array records.
  // Within one source, the URL still de-duplicates repeat sightings.
  const match = sources.find(item =>
    item.name === entry.name
    && (item.type === entry.type
      || (canonicalizeUrl(item.url, item.url) || item.url) === (canonicalizeUrl(entry.url, entry.url) || entry.url)));

  if (match) {
    match.lastSeenAt = entry.lastSeenAt || new Date();
    if (!match.url && entry.url) match.url = entry.url;
  } else {
    sources.push({
      name: entry.name,
      type: entry.type,
      url: entry.url || null,
      isCanonical: false,
      firstSeenAt: entry.firstSeenAt || new Date(),
      lastSeenAt: entry.lastSeenAt || new Date()
    });
  }

  sources.sort((a, b) => rankOf(a.type) - rankOf(b.type));
  sources.forEach((item, index) => { item.isCanonical = index === 0; });
  return sources;
}

/** Merges a LinkedIn/Indeed/Internshala reference, de-duplicated by source+url. */
export function mergeExternalReferences(existingReferences, references = []) {
  const merged = Array.isArray(existingReferences) ? [...existingReferences] : [];
  for (const reference of references) {
    if (!reference?.source || !reference?.url) continue;
    const exists = merged.some(item => item.source === reference.source && item.url === reference.url);
    if (!exists) merged.push({ source: reference.source, url: reference.url });
  }
  return merged;
}
