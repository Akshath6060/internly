import { config } from '../../config.js';
import { BaseScraper } from '../BaseScraper.js';
import { SourceBlockedError } from '../errors.js';

/**
 * Indeed source adapter.
 *
 * VERIFIED (2026-08-16):
 *  - robots.txt for User-agent: * disallows /viewjob?, /jobs/IN/, /job/, /rss,
 *    /*&start= (which is how result pagination works) and every other country's
 *    /jobs/{CC}/ path. Job detail pages and India job search are both off-limits.
 *  - docs.indeed.com documents employer-side APIs only - Job Sync (publishing jobs
 *    TO Indeed), Indeed Apply, and Sponsored Jobs - all gated behind partner
 *    approval. The public Publisher/job-search API was retired.
 *
 * There is therefore no permitted programmatic job-search interface for this project.
 * This adapter reports that fact and stops. It deliberately contains no HTML parsing
 * and no browser fallback: browser-scraping Indeed is precisely what the robots
 * directives above disallow, and "the API is unavailable" is not a licence to do it.
 *
 * If Indeed grants partner access, set INDEED_JOB_SEARCH_ENDPOINT plus the
 * credentials and the adapter will use that endpoint.
 */
export class IndeedSourceAdapter extends BaseScraper {
  /** Pure availability report, shared by preflight and the Test Connection endpoint. */
  static describeAvailableMethod(credentials = config.sources.indeed) {
    const hasCredentials = Boolean(credentials.apiKey || (credentials.clientId && credentials.clientSecret));

    if (credentials.jobSearchEndpoint && hasCredentials) {
      return {
        available: true,
        integrationStatus: 'available',
        message: 'A partner-provided Indeed job-search endpoint and credentials are configured.'
      };
    }
    if (hasCredentials) {
      return {
        available: false,
        integrationStatus: 'requires_credentials',
        message: 'Indeed credentials are set but INDEED_JOB_SEARCH_ENDPOINT is not. '
          + 'No permitted programmatic job-search interface available: Indeed\'s documented APIs '
          + '(Job Sync, Indeed Apply, Sponsored Jobs) are employer-side and partner-gated, and the '
          + 'public Publisher job-search API was retired.'
      };
    }
    return {
      available: false,
      integrationStatus: 'requires_credentials',
      message: 'No permitted programmatic job-search interface available. Indeed\'s robots.txt disallows '
        + '/viewjob? and /jobs/IN/ for general agents, and its remaining APIs are employer-side and '
        + 'partner-gated. Browser scraping is intentionally not implemented as a fallback.'
    };
  }

  async preflight() {
    const method = IndeedSourceAdapter.describeAvailableMethod();
    if (!method.available) {
      throw new SourceBlockedError(method.message, { integrationStatus: method.integrationStatus });
    }
    await super.preflight();
  }

  getStartUrl() {
    const endpoint = new URL(config.sources.indeed.jobSearchEndpoint);
    const query = this.source.query || {};
    if (query.keywords?.length) endpoint.searchParams.set('q', query.keywords.join(' OR '));
    if (query.locations?.length) endpoint.searchParams.set('l', query.locations[0]);
    if (query.maxResults) endpoint.searchParams.set('limit', String(Math.min(query.maxResults, 100)));
    return endpoint.toString();
  }

  async fetchPage(pageUrl, attempt = 0) {
    const { apiKey } = config.sources.indeed;
    if (apiKey) {
      this.source.headers = new Map([
        ...(this.source.headers instanceof Map ? this.source.headers : Object.entries(this.source.headers || {})),
        ['Authorization', `Bearer ${apiKey}`]
      ]);
    }
    return super.fetchPage(pageUrl, attempt);
  }

  parseListings(payload) {
    // Shape depends on the partner agreement; accept the two documented envelopes
    // rather than inventing a schema for an API we cannot see.
    const results = payload?.results || payload?.jobs;
    if (!Array.isArray(results)) {
      throw new Error('Indeed API response did not contain a "results" or "jobs" array');
    }
    return results.map(job => toRawListing(job, this.source));
  }
}

/** Maps one partner-API job onto the raw shape the normaliser expects. */
export function toRawListing(job, source) {
  return {
    title: job.title || '',
    companyName: job.company || job.companyName || source.companyName || source.name,
    location: job.formattedLocation || job.location || '',
    workMode: job.remote ? 'remote' : job.formattedLocation || job.location || '',
    employmentType: job.jobType || '',
    description: job.snippet || job.description || '',
    requiredSkills: [],
    applicationUrl: job.url || job.jobUrl,
    // Section 11: when Indeed hands back the employer's own application page,
    // that is the canonical destination and Indeed stays as attribution only.
    canonicalApplicationUrl: job.employerApplyUrl || job.companyApplyUrl || undefined,
    originalPlatform: 'Indeed',
    externalReferences: job.url ? [{ source: 'indeed', url: job.url }] : [],
    externalId: job.jobkey || job.id ? String(job.jobkey || job.id) : undefined,
    sourceUrl: job.url || job.jobUrl,
    publishedAt: job.date || job.postedDate || undefined
  };
}
