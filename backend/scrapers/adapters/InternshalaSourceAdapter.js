import { config } from '../../config.js';
import { BaseScraper } from '../BaseScraper.js';
import { SourceBlockedError } from '../errors.js';

/**
 * Internshala source adapter.
 *
 * VERIFIED (2026-08-16), both checks failed:
 *
 * 1. robots.txt (https://internshala.com/robots.txt), User-agent: * -
 *        Disallow: /internship/details/
 *        Disallow: /internship/search/
 *        Disallow: /job/search/
 *        Disallow: /api/
 *        Disallow: /*?*          <- every URL carrying a query string
 *    The internship listing, search and detail paths are all disallowed, and the
 *    query-string rule blocks paginated category pages too.
 *
 * 2. Terms (https://internshala.com/terms) - "You are specifically prohibited from:
 *    ... (ii) using any data mining or similar data gathering or extraction methods",
 *    plus a separate clause expressly prohibiting "automated systems, software, bots,
 *    spiders, scripts ... to access, extract, scrape, crawl, data mine, reproduce,
 *    redistribute, or copy any content" from the site.
 *
 * Automated collection from Internshala is therefore not permitted, and this adapter
 * does not do it. No Axios+Cheerio parsing path exists here, because writing one
 * would only be useful for doing the thing the terms above prohibit. The adapter is
 * seeded disabled with `integrationStatus: "restricted"` and reports the limitation
 * to the admin instead.
 *
 * If Internshala grants written permission or a partner feed, set
 * INTERNSHALA_PARTNER_ENDPOINT (and INTERNSHALA_API_KEY if required) and this adapter
 * will read that endpoint - the permitted route, not the prohibited one.
 */
export class InternshalaSourceAdapter extends BaseScraper {
  /** Pure availability report, shared by preflight and the Test Connection endpoint. */
  static describeAvailableMethod(credentials = config.sources.internshala) {
    if (credentials.partnerEndpoint) {
      return {
        available: true,
        integrationStatus: 'available',
        message: 'A partner-provided Internshala endpoint is configured and will be used instead of page scraping.'
      };
    }
    return {
      available: false,
      integrationStatus: 'restricted',
      message: 'Automated collection is not permitted. Internshala\'s robots.txt disallows /internship/details/, '
        + '/internship/search/ and all query-string URLs for general agents, and its terms prohibit '
        + '"data mining or similar data gathering or extraction methods". No public API or feed is offered. '
        + 'Configure INTERNSHALA_PARTNER_ENDPOINT only with written permission.'
    };
  }

  async preflight() {
    const method = InternshalaSourceAdapter.describeAvailableMethod();
    if (!method.available) {
      throw new SourceBlockedError(method.message, { integrationStatus: method.integrationStatus });
    }
    await super.preflight();
  }

  getStartUrl() {
    const endpoint = new URL(config.sources.internshala.partnerEndpoint);
    const query = this.source.query || {};
    if (query.keywords?.length) endpoint.searchParams.set('keywords', query.keywords.join(','));
    if (query.locations?.length) endpoint.searchParams.set('locations', query.locations.join(','));
    if (query.maxResults) endpoint.searchParams.set('limit', String(query.maxResults));
    return endpoint.toString();
  }

  async fetchPage(pageUrl, attempt = 0) {
    const { apiKey } = config.sources.internshala;
    if (apiKey) {
      this.source.headers = new Map([
        ...(this.source.headers instanceof Map ? this.source.headers : Object.entries(this.source.headers || {})),
        ['Authorization', `Bearer ${apiKey}`]
      ]);
    }
    return super.fetchPage(pageUrl, attempt);
  }

  parseListings(payload) {
    const results = payload?.internships || payload?.results || payload?.data;
    if (!Array.isArray(results)) {
      throw new Error('Internshala partner response did not contain an array of internships');
    }
    return results.map(item => toRawListing(item, this.source));
  }
}

/**
 * Maps one partner-feed internship onto the raw shape the normaliser expects.
 * Only public internship fields are read - never student profiles, employer
 * dashboards, or application data.
 */
export function toRawListing(item, source) {
  return {
    title: item.title || item.profile || '',
    companyName: item.companyName || item.company_name || '',
    location: item.location || '',
    workMode: item.workMode || item.work_from_home ? 'remote' : item.location || '',
    duration: item.duration || '',
    stipend: item.stipend,
    description: item.description || '',
    requiredSkills: item.requiredSkills || item.skills || [],
    applicationUrl: item.applicationUrl || item.application_url || item.url,
    externalId: item.id ? String(item.id) : undefined,
    sourceUrl: item.sourceUrl || item.url,
    applicationDeadline: item.applicationDeadline || item.deadline || undefined,
    publishedAt: item.startDate || item.postedOn || undefined,
    originalPlatform: 'Internshala'
  };
}
