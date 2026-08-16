import * as cheerio from 'cheerio';
import { createContentHash } from '../utils/contentHash.js';
import { canonicalizeUrl, safeUrl } from '../utils/canonicalUrl.js';

const canonicalSkills = new Map([
  ['js', 'javascript'], ['reactjs', 'react'], ['react.js', 'react'],
  ['nodejs', 'node.js'], ['node', 'node.js'],
  ['mongo', 'mongodb'], ['ts', 'typescript'],
  ['aws ec2', 'amazon ec2'], ['py', 'python']
]);
export const normalizeSkill = value => canonicalSkills.get(String(value).trim().toLowerCase()) || String(value).trim().toLowerCase();
export const normalizeWorkMode = value => /remote|work.?from.?home|wfh/i.test(value || '') ? 'remote' : /hybrid/i.test(value || '') ? 'hybrid' : 'onsite';

/** Strips HTML tags and decodes entities, collapsing whitespace. */
export const cleanText = value => cheerio.load(`<div>${value ?? ''}</div>`)('div').text().replace(/\s+/g, ' ').trim();

export { safeUrl };

export function parseStipend(value) {
  if (value && typeof value === 'object' && ('minimum' in value || 'maximum' in value)) {
    return { minimum: Number(value.minimum) || 0, maximum: Number(value.maximum) || Number(value.minimum) || 0 };
  }
  const text = String(value || '').replace(/,/g, '');
  const numbers = [...text.matchAll(/\d+(?:\.\d+)?/g)].map(match => Number(match[0]) * (/k/i.test(text) ? 1000 : 1));
  return { minimum: numbers[0] || 0, maximum: numbers[1] || numbers[0] || 0 };
}

function parseDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Cleans, decodes, and standardises a raw scraped listing into the shape
 * stored on the Internship model. Missing optional fields become null/[].
 */
export function normalizeListing(raw, source) {
  const title = cleanText(raw.title);
  const companyName = cleanText(raw.companyName);
  const description = cleanText(raw.description);
  const location = cleanText(raw.location) || null;
  const applicationUrl = safeUrl(raw.applicationUrl, source.baseUrl);

  const listing = {
    title,
    companyName,
    companyDomain: raw.companyDomain ? String(raw.companyDomain).trim().toLowerCase() : null,
    companyWebsite: safeUrl(raw.companyWebsite, source.baseUrl),
    description,
    responsibilities: (raw.responsibilities || []).map(cleanText).filter(Boolean),
    requiredSkills: [...new Set((raw.requiredSkills || []).map(cleanText).filter(Boolean).map(normalizeSkill))],
    preferredSkills: [...new Set((raw.preferredSkills || []).map(cleanText).filter(Boolean).map(normalizeSkill))],
    location,
    workMode: normalizeWorkMode(raw.workMode || raw.location),
    duration: cleanText(raw.duration) || null,
    stipend: parseStipend(raw.stipend),
    currency: raw.currency || 'INR',
    applicationDeadline: parseDate(raw.applicationDeadline),
    applicationUrl,
    // Adapters that can resolve an opening back to the employer's own careers page
    // pass `canonicalApplicationUrl` explicitly; otherwise we canonicalise the
    // application URL we were given.
    canonicalApplicationUrl: canonicalizeUrl(raw.canonicalApplicationUrl || raw.applicationUrl, source.baseUrl),
    sourceName: source.name,
    sourceUrl: safeUrl(raw.sourceUrl || source.baseUrl, source.baseUrl),
    // Where the opening was originally advertised, when we collected it elsewhere.
    originalPlatform: raw.originalPlatform || source.originalPlatform || undefined,
    // Portals we may not collect from, kept as references only.
    externalReferences: (raw.externalReferences || [])
      .map(reference => ({ source: reference.source, url: safeUrl(reference.url, source.baseUrl) }))
      .filter(reference => reference.source && reference.url),
    // Left undefined (not null) when absent: this field sits in a sparse unique
    // index with sourceName, and an explicit null would collide across every
    // listing from a source that doesn't publish stable external IDs.
    externalId: raw.externalId || undefined,
    publishedAt: parseDate(raw.publishedAt),
    scrapedAt: new Date(),
    lastSeenAt: new Date()
  };
  listing.contentHash = createContentHash(listing);
  return listing;
}
