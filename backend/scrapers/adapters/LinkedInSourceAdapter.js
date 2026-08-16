import { config } from '../../config.js';
import { BaseScraper } from '../BaseScraper.js';
import { SourceBlockedError } from '../errors.js';

/**
 * LinkedIn source adapter.
 *
 * VERIFIED (2026-08-16): https://www.linkedin.com/robots.txt ends with
 *
 *     User-agent: *
 *     Disallow: /
 *     # Notice: If you would like to crawl LinkedIn,
 *     # please email whitelist-crawl@linkedin.com to apply for white listing.
 *
 * and separately disallows /jobs-guest/ and /api/jobPostings/jobs*. LinkedIn's Talent
 * Solutions APIs are partner-gated and scoped to posting and managing an employer's
 * OWN jobs; there is no public job-search read API.
 *
 * This adapter therefore NEVER fetches a LinkedIn page. There is deliberately no
 * Puppeteer path, no login, no cookie or session reuse, and no CAPTCHA handling
 * anywhere in this file - collecting LinkedIn listings that way is exactly what the
 * robots directive above forbids.
 *
 * Three permitted methods are supported instead:
 *
 *   Method A - Official LinkedIn API. Used only when credentials AND an explicit
 *              authorisation flag are present. Absent those, reports and stops.
 *   Method B - Reference only. A LinkedIn URL discovered through a permitted source
 *              is stored in `externalReferences`; the page itself is never fetched.
 *   Method C - Original ATS. The opening is collected from the employer's Greenhouse
 *              / Lever / Ashby board instead, with originalPlatform: "LinkedIn".
 */
export class LinkedInSourceAdapter extends BaseScraper {
  /**
   * Reports which of the three methods is actually usable right now. Pure, so the
   * admin "Test Connection" endpoint and the scrape preflight give the same answer.
   */
  static describeAvailableMethod(credentials = config.sources.linkedin) {
    const hasCredentials = Boolean(credentials.clientId && credentials.clientSecret && credentials.accessToken);

    if (hasCredentials && credentials.jobSearchAuthorized) {
      return {
        method: 'A',
        available: true,
        integrationStatus: 'available',
        message: 'Official LinkedIn API credentials and job-search authorization are configured.'
      };
    }
    if (hasCredentials) {
      return {
        method: 'A',
        available: false,
        integrationStatus: 'requires_credentials',
        message: 'LinkedIn API credentials are present but LINKEDIN_JOB_SEARCH_AUTHORIZED is not set. '
          + 'LinkedIn direct job-search API access is unavailable for this account: the Talent Solutions '
          + 'APIs cover posting and managing an employer\'s own jobs, not retrieving public job-search results.'
      };
    }
    return {
      method: 'B/C',
      available: false,
      integrationStatus: 'requires_credentials',
      message: 'Authorized LinkedIn API access is required. LinkedIn robots.txt disallows all automated '
        + 'crawling (User-agent: * / Disallow: /), so listings are collected from the employer\'s own '
        + 'careers page or ATS instead, with the LinkedIn URL kept only as a reference.'
    };
  }

  async preflight() {
    const method = LinkedInSourceAdapter.describeAvailableMethod();
    if (!method.available) {
      throw new SourceBlockedError(method.message, { integrationStatus: method.integrationStatus, details: { method: method.method } });
    }
    await super.preflight();
  }

  getStartUrl() {
    // Only reachable when Method A is authorized; the caller supplies the exact
    // partner endpoint their agreement covers rather than us guessing a URL.
    if (!this.source.listingUrl) {
      throw new SourceBlockedError(
        'An authorized LinkedIn API endpoint must be configured on this source before it can run.',
        { integrationStatus: 'requires_credentials' }
      );
    }
    return this.source.listingUrl;
  }

  async fetchPage(pageUrl, attempt = 0) {
    // Bearer token from the environment; never a session cookie or scraped credential.
    this.source.headers = new Map([
      ...(this.source.headers instanceof Map ? this.source.headers : Object.entries(this.source.headers || {})),
      ['Authorization', `Bearer ${config.sources.linkedin.accessToken}`],
      ['X-Restli-Protocol-Version', '2.0.0']
    ]);
    return super.fetchPage(pageUrl, attempt);
  }

  parseListings(payload) {
    const elements = payload?.elements;
    if (!Array.isArray(elements)) {
      throw new Error('LinkedIn API response did not contain an "elements" array');
    }
    return elements.map(element => toRawListing(element, this.source));
  }
}

/**
 * Builds the reference entry stored on an internship that was collected from a
 * permitted source but is also advertised on LinkedIn (Method B). The LinkedIn page
 * is recorded, never fetched.
 */
export function buildLinkedInReference(url) {
  if (!url || !/^https?:\/\/([a-z]+\.)?linkedin\.com\//i.test(url)) return null;
  return { source: 'linkedin', url };
}

/** Maps one authorized-API job element onto the raw shape the normaliser expects. */
export function toRawListing(element, source) {
  return {
    title: element.title?.text || element.title || '',
    companyName: element.companyName || element.companyDetails?.company?.name || source.companyName || source.name,
    location: element.formattedLocation || element.location || '',
    workMode: element.workplaceTypes?.join(', ') || element.formattedLocation || '',
    employmentType: element.employmentStatus || '',
    description: element.description?.text || element.description || '',
    requiredSkills: [],
    applicationUrl: element.applyMethod?.companyApplyUrl || element.jobPostingUrl,
    // Method C: when the authorized API reveals the employer's own application page,
    // that URL is the canonical destination and LinkedIn becomes the origin note.
    canonicalApplicationUrl: element.applyMethod?.companyApplyUrl || undefined,
    originalPlatform: 'LinkedIn',
    externalReferences: [buildLinkedInReference(element.jobPostingUrl)].filter(Boolean),
    externalId: element.id ? String(element.id) : undefined,
    sourceUrl: element.jobPostingUrl,
    publishedAt: element.listedAt ? new Date(element.listedAt).toISOString() : undefined
  };
}
