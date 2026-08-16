import { BaseScraper } from '../BaseScraper.js';
import { SourceBlockedError } from '../errors.js';

export const LEVER_API_BASE = 'https://api.lever.co/v0/postings';

/**
 * Lever public postings API - GET api.lever.co/v0/postings/{site}?mode=json
 *
 * Public, unauthenticated, and the documented way to render a Lever board on your own
 * site. robots.txt on api.lever.co is `Allow: /` with `Crawl-delay: 1`, which the
 * source's requestDelayMs (>= 1000ms) honours.
 *
 * One request returns the whole board, so there is no pagination.
 */
export class LeverSourceAdapter extends BaseScraper {
  async preflight() {
    await super.preflight();
    if (!this.source.companySlug) {
      throw new SourceBlockedError(
        'No Lever company slug is configured for this source.',
        { integrationStatus: 'broken' }
      );
    }
    if ((this.source.requestDelayMs ?? 0) < 1000) {
      // Lever publishes Crawl-delay: 1. Refuse rather than quietly exceed it.
      throw new SourceBlockedError(
        `Lever publishes Crawl-delay: 1; this source is configured with requestDelayMs=${this.source.requestDelayMs}. Raise it to at least 1000.`,
        { integrationStatus: 'broken' }
      );
    }
  }

  getStartUrl() {
    return `${LEVER_API_BASE}/${encodeURIComponent(this.source.companySlug)}?mode=json`;
  }

  parseListings(payload) {
    if (!Array.isArray(payload)) {
      throw new Error('Lever response was not an array of postings');
    }
    return payload.map(posting => toRawListing(posting, this.source));
  }
}

/** Flattens Lever's `lists` blocks (Responsibilities, Requirements, ...) into text. */
export function flattenLeverLists(lists = []) {
  return lists
    .map(list => [list.text, list.content].filter(Boolean).join(': '))
    .filter(Boolean)
    .join('\n');
}

/** Maps one Lever posting onto the raw shape the normaliser expects. */
export function toRawListing(posting, source) {
  const categories = posting.categories || {};
  const location = categories.allLocations?.join('; ') || categories.location || '';

  return {
    title: posting.text || '',
    companyName: source.companyName || source.name,
    companyDomain: source.companyDomain || undefined,
    companyWebsite: source.careersUrl || undefined,
    location,
    // Lever exposes a structured workplaceType ("onsite" | "remote" | "hybrid").
    workMode: posting.workplaceType || location,
    // `commitment` is Lever's employment type and reads "Internship" for interns -
    // structured data the classifier trusts ahead of the title.
    employmentType: categories.commitment || '',
    department: [categories.department, categories.team].filter(Boolean).join(', '),
    description: [posting.descriptionPlain, flattenLeverLists(posting.lists), posting.additionalPlain]
      .filter(Boolean)
      .join('\n'),
    requiredSkills: [],
    // hostedUrl is the public posting page; applyUrl is the bare form. The posting
    // page is what a student should land on, and it links onward to the form.
    applicationUrl: posting.hostedUrl || posting.applyUrl,
    externalId: posting.id ? String(posting.id) : undefined,
    sourceUrl: posting.hostedUrl || posting.applyUrl,
    country: posting.country || '',
    // createdAt is epoch milliseconds as a string.
    publishedAt: posting.createdAt ? new Date(Number(posting.createdAt)).toISOString() : undefined
  };
}
