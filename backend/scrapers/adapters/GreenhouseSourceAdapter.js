import * as cheerio from 'cheerio';
import { BaseScraper } from '../BaseScraper.js';
import { SourceBlockedError } from '../errors.js';
import { pickCanonicalApplicationUrl } from '../utils/sourceAttribution.js';

export const GREENHOUSE_API_BASE = 'https://boards-api.greenhouse.io/v1/boards';

/**
 * Greenhouse Job Board API - https://developers.greenhouse.io/job-board.html
 *
 * Official, documented, unauthenticated GET API whose stated purpose is exporting a
 * company's public job board so developers can build their own careers site. One
 * request returns the whole board, so there is no pagination.
 *
 * robots.txt on boards-api.greenhouse.io disallows only /embed/; /v1/boards/ is allowed.
 */
export class GreenhouseSourceAdapter extends BaseScraper {
  async preflight() {
    await super.preflight();
    if (!this.source.boardToken) {
      throw new SourceBlockedError(
        'No Greenhouse board token is configured for this source.',
        { integrationStatus: 'broken' }
      );
    }
  }

  getStartUrl() {
    // content=true returns each posting's full description in the same response,
    // which avoids one extra HTTP request per listing.
    return `${GREENHOUSE_API_BASE}/${encodeURIComponent(this.source.boardToken)}/jobs?content=true`;
  }

  parseListings(payload) {
    const jobs = payload?.jobs;
    if (!Array.isArray(jobs)) {
      throw new Error('Greenhouse response did not contain a "jobs" array');
    }
    return jobs.map(job => toRawListing(job, this.source));
  }
}

/**
 * Greenhouse double-encodes `content`: the field holds HTML whose angle brackets are
 * themselves entity-escaped (`&lt;p&gt;`). One decode pass turns it back into HTML;
 * the normaliser's cleanText then strips the tags. Decoding only once here leaves
 * literal "<p>" text in the stored description.
 */
export function decodeGreenhouseContent(content) {
  if (!content) return '';
  return cheerio.load(`<div>${content}</div>`)('div').text();
}

/** Maps one Greenhouse job post onto the raw shape the normaliser expects. */
export function toRawListing(job, source) {
  // `offices[].location` is the fully-qualified place ("Bengaluru, Karnataka, India");
  // `location.name` is often just the city. Prefer the richer one for matching.
  const officeLocation = job.offices?.map(office => office.location).filter(Boolean).join('; ');
  const location = officeLocation || job.location?.name || '';

  return {
    title: job.title || '',
    companyName: job.company_name || source.companyName || source.name,
    companyDomain: source.companyDomain || undefined,
    companyWebsite: source.careersUrl || undefined,
    location,
    // Greenhouse has no structured work-mode field; let the normaliser infer it
    // from the location text rather than inventing a value.
    workMode: location,
    department: job.departments?.map(department => department.name).join(', ') || '',
    description: decodeGreenhouseContent(job.content),
    // Greenhouse publishes no structured skills. Left empty rather than guessed.
    requiredSkills: [],
    applicationUrl: job.absolute_url,
    canonicalApplicationUrl: pickCanonicalApplicationUrl({
      employerUrl: job.absolute_url,
      atsUrl: job.absolute_url,
      baseUrl: GREENHOUSE_API_BASE
    }),
    externalId: job.id != null ? String(job.id) : undefined,
    sourceUrl: job.absolute_url,
    applicationDeadline: job.application_deadline || undefined,
    publishedAt: job.first_published || job.updated_at || undefined
  };
}
