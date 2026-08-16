import { BaseScraper } from '../BaseScraper.js';
import { SourceBlockedError } from '../errors.js';

export const SMARTRECRUITERS_API_BASE = 'https://api.smartrecruiters.com/v1/companies';
export const SMARTRECRUITERS_JOBS_BASE = 'https://jobs.smartrecruiters.com';

/**
 * SmartRecruiters public Posting API - GET /v1/companies/{identifier}/postings
 *
 * VERIFIED RESTRICTED. The API itself is public and unauthenticated, but robots.txt
 * on api.smartrecruiters.com reads:
 *
 *     User-agent: LinkedInBot
 *     Allow: /v1/companies/
 *     User-agent: *
 *     Disallow: /
 *
 * SmartRecruiters therefore grants automated access to exactly one named agent and
 * disallows every other. Internly is not that agent, so this adapter ships seeded as
 * `integrationStatus: "restricted"` and the preflight in BaseScraper refuses to run
 * it. The implementation is complete so that an admin who obtains written permission
 * from SmartRecruiters can flip the status and use it - not so it can be run anyway.
 */
export class SmartRecruitersSourceAdapter extends BaseScraper {
  async preflight() {
    await super.preflight();
    if (!this.source.companyIdentifier) {
      throw new SourceBlockedError(
        'No SmartRecruiters company identifier is configured for this source.',
        { integrationStatus: 'broken' }
      );
    }
  }

  getStartUrl() {
    const limit = Math.min(this.source.query?.maxResults ?? 100, 100);
    return `${SMARTRECRUITERS_API_BASE}/${encodeURIComponent(this.source.companyIdentifier)}/postings?limit=${limit}&offset=0`;
  }

  parseListings(payload) {
    const content = payload?.content;
    if (!Array.isArray(content)) {
      throw new Error('SmartRecruiters response did not contain a "content" array');
    }
    this.totalFound = payload.totalFound ?? content.length;
    return content.map(posting => toRawListing(posting, this.source));
  }

  /** Offset pagination, bounded by the source's maxPages and the reported total. */
  async getNextPageUrl(_payload, _currentUrl, pageNumber) {
    const limit = Math.min(this.source.query?.maxResults ?? 100, 100);
    const offset = pageNumber * limit;
    if (this.totalFound == null || offset >= this.totalFound) return null;
    return `${SMARTRECRUITERS_API_BASE}/${encodeURIComponent(this.source.companyIdentifier)}/postings?limit=${limit}&offset=${offset}`;
  }
}

/** Maps one SmartRecruiters posting onto the raw shape the normaliser expects. */
export function toRawListing(posting, source) {
  const place = posting.location || {};
  const location = [place.city, place.region, place.country].filter(Boolean).join(', ');
  const companyIdentifier = posting.company?.identifier || source.companyIdentifier;

  return {
    title: posting.name || '',
    companyName: posting.company?.name || source.companyName || source.name,
    companyDomain: source.companyDomain || undefined,
    companyWebsite: source.careersUrl || undefined,
    location,
    workMode: place.remote ? 'remote' : location,
    isRemote: place.remote === true,
    employmentType: posting.typeOfEmployment?.label || '',
    department: posting.department?.label || posting.function?.label || '',
    description: posting.jobAd?.sections?.jobDescription?.text || '',
    requiredSkills: [],
    applicationUrl: `${SMARTRECRUITERS_JOBS_BASE}/${companyIdentifier}/${posting.id}`,
    externalId: posting.id ? String(posting.id) : undefined,
    sourceUrl: `${SMARTRECRUITERS_JOBS_BASE}/${companyIdentifier}/${posting.id}`,
    publishedAt: posting.releasedDate || undefined
  };
}
