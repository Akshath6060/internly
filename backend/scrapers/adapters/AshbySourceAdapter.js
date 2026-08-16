import { BaseScraper } from '../BaseScraper.js';
import { SourceBlockedError } from '../errors.js';

export const ASHBY_API_BASE = 'https://api.ashbyhq.com/posting-api/job-board';

/**
 * Ashby public job posting API -
 * https://developers.ashbyhq.com/docs/public-job-posting-api
 *
 * Public and unauthenticated; documented as the way to build a custom job board.
 * api.ashbyhq.com serves no robots.txt (401), so no crawl directive applies to the
 * API host; the endpoint is nonetheless an official published interface.
 *
 * One request returns the whole board, so there is no pagination.
 */
export class AshbySourceAdapter extends BaseScraper {
  async preflight() {
    await super.preflight();
    if (!this.source.companySlug) {
      throw new SourceBlockedError(
        'No Ashby job board name is configured for this source.',
        { integrationStatus: 'broken' }
      );
    }
  }

  getStartUrl() {
    return `${ASHBY_API_BASE}/${encodeURIComponent(this.source.companySlug)}?includeCompensation=true`;
  }

  parseListings(payload) {
    const jobs = payload?.jobs;
    if (!Array.isArray(jobs)) {
      throw new Error('Ashby response did not contain a "jobs" array');
    }
    // isListed === false means the employer has unpublished the posting from their
    // public board; collecting it would surface a role students cannot apply to.
    return jobs.filter(job => job.isListed !== false).map(job => toRawListing(job, this.source));
  }
}

/**
 * Ashby publishes compensation as tier summaries rather than numbers. Only a summary
 * string is available, so it is passed through for the normaliser's stipend parser to
 * read what it can; nothing is inferred when the employer published nothing.
 */
export function extractAshbyCompensation(compensation) {
  if (!compensation) return undefined;
  return compensation.compensationTierSummary || compensation.scrapeableCompensationSalarySummary || undefined;
}

/** Maps one Ashby posting onto the raw shape the normaliser expects. */
export function toRawListing(job, source) {
  const secondary = (job.secondaryLocations || []).map(item => item.location).filter(Boolean);
  const location = [job.location, ...secondary].filter(Boolean).join('; ');

  return {
    title: job.title || '',
    companyName: source.companyName || source.name,
    companyDomain: source.companyDomain || undefined,
    companyWebsite: source.careersUrl || undefined,
    location,
    workMode: job.workplaceType || location,
    isRemote: job.isRemote === true,
    // Ashby's employmentType reads "Intern" for internships - structured data.
    employmentType: job.employmentType || '',
    department: [job.department, job.team].filter(Boolean).join(', '),
    description: job.descriptionPlain || job.descriptionHtml || '',
    requiredSkills: [],
    stipend: extractAshbyCompensation(job.compensation),
    applicationUrl: job.jobUrl || job.applyUrl,
    externalId: job.id ? String(job.id) : undefined,
    sourceUrl: job.jobUrl || job.applyUrl,
    publishedAt: job.publishedAt || undefined
  };
}
