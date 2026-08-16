/**
 * Thrown when a source must not be contacted at all - robots.txt or the site's terms
 * disallow automated collection, or required API credentials are absent.
 *
 * This is deliberately not a scrape failure. A failure means "we tried and it broke,
 * retry later"; a block means "we did not try, and retrying changes nothing until a
 * human obtains permission or credentials". The queue must not retry these.
 */
export class SourceBlockedError extends Error {
  constructor(message, { integrationStatus = 'restricted', details = null } = {}) {
    super(message);
    this.name = 'SourceBlockedError';
    this.integrationStatus = integrationStatus;
    this.details = details;
  }
}
