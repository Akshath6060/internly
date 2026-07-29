import axios from 'axios';
import { config } from '../config.js';
import { Internship, ScrapeJob, ScrapeJobLog } from '../models.js';
import { findDuplicateInternship } from '../services/internshipDeduplicationService.js';
import { verifyInternship } from '../services/internshipVerificationService.js';
import { normalizeListing } from './normalizers/internshipNormalizer.js';
import { validateListing as validateListingShape } from './validators/internshipValidator.js';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Shared scraping engine. Adapters (StaticHtmlScraper, PuppeteerScraper,
 * ApiScraper, RssScraper) extend this and implement parseListings() at a
 * minimum. All progress is written to MongoDB as it happens so the admin
 * can poll live status - nothing is simulated on the frontend.
 */
export class BaseScraper {
  constructor(source, jobId) {
    this.source = source;
    this.jobId = jobId;
    this.counters = { pagesVisited: 0, itemsFound: 0, itemsInserted: 0, itemsUpdated: 0, duplicatesFound: 0, itemsFlagged: 0 };
    this.warnings = [];
  }

  /** Adapters override this to set up a browser, HTTP client, etc. */
  async initialise() {}

  /** Adapters override this to release resources (e.g. close a browser). */
  async cleanup() {}

  async log(level, message, context) {
    this.warnings.push({ level, message });
    await ScrapeJobLog.create({ jobId: this.jobId, level, message, context }).catch(() => {});
  }

  async updateProgress(update) {
    await ScrapeJob.findByIdAndUpdate(this.jobId, {
      ...(update.$inc ? { $inc: update.$inc } : {}),
      $set: { lastProgressAt: new Date(), ...(update.$set || {}) }
    });
  }

  /** Responsible fetch: descriptive UA, timeout, per-source delay, bounded retries on 5xx. */
  async fetchPage(pageUrl, attempt = 0) {
    await wait(this.source.requestDelayMs ?? config.scraper.defaultDelayMs);
    try {
      return await axios.get(pageUrl, {
        timeout: config.scraper.requestTimeoutMs,
        maxRedirects: 4,
        headers: {
          'User-Agent': config.scraper.userAgent,
          ...Object.fromEntries(this.source.headers instanceof Map ? this.source.headers : Object.entries(this.source.headers || {}))
        }
      });
    } catch (error) {
      const retryable = !error.response || error.response.status >= 500 || error.code === 'ECONNABORTED';
      if (attempt < 2 && retryable) {
        await wait(500 * 2 ** attempt);
        return this.fetchPage(pageUrl, attempt + 1);
      }
      throw error;
    }
  }

  /** Adapters must implement this: raw page content -> array of raw listing objects. */
  // eslint-disable-next-line class-methods-use-this
  parseListings() {
    throw new Error('parseListings must be implemented by a source adapter');
  }

  /** Optional per-listing detail-page fetch. Default: no extra request. */
  async parseListingDetails(listing) {
    return listing;
  }

  normaliseListing(listing) {
    return normalizeListing(listing, this.source);
  }

  validateListing(listing) {
    return validateListingShape(listing);
  }

  /** Adapters with paginated static/JS pages override this. Default: single page. */
  async getNextPageUrl() {
    return null;
  }

  async saveListing(listing) {
    const duplicate = await findDuplicateInternship(listing);
    if (duplicate) {
      duplicate.lastSeenAt = new Date();
      if (listing.description) duplicate.description = listing.description;
      if (listing.applicationDeadline) duplicate.applicationDeadline = listing.applicationDeadline;
      if (listing.stipend) duplicate.stipend = listing.stipend;
      await duplicate.save();
      this.counters.duplicatesFound += 1;
      this.counters.itemsUpdated += 1;
      await this.updateProgress({ $inc: { duplicatesFound: 1, itemsUpdated: 1 } });
      return { outcome: 'updated', internship: duplicate };
    }

    const verification = await verifyInternship(listing, { checkDns: true, checkRedirects: true });
    const saved = await Internship.create({ ...listing, ...verification, isActive: verification.verificationStatus !== 'rejected' });
    this.counters.itemsInserted += 1;
    const flagged = verification.verificationStatus === 'flagged' ? 1 : 0;
    if (flagged) this.counters.itemsFlagged += 1;
    await this.updateProgress({ $inc: { itemsInserted: 1, itemsFlagged: flagged } });
    return { outcome: 'inserted', internship: saved };
  }

  /**
   * Runs the full page-by-page scrape. Returns a summary; the caller
   * (scraperService.executeScrapeJob) decides completed/partially_completed/
   * failed based on it. A single bad listing never aborts the job.
   */
  async run() {
    const maxPages = Math.min(
      this.source.pagination?.maxPages || this.source.maxPages || 1,
      config.scraper.maxPages
    );
    let pageUrl = this.source.listingUrl || this.source.baseUrl;
    let pageNumber = 0;

    while (pageUrl && pageNumber < maxPages) {
      pageNumber += 1;
      let response;
      try {
        response = await this.fetchPage(pageUrl);
      } catch (error) {
        await this.log('error', `Failed to fetch page ${pageNumber} (${pageUrl}): ${error.message}`);
        break;
      }

      let rawListings;
      try {
        rawListings = (await this.parseListings(response.data)) || [];
      } catch (error) {
        await this.log('error', `Failed to parse page ${pageNumber}: ${error.message}`);
        break;
      }

      this.counters.pagesVisited += 1;
      this.counters.itemsFound += rawListings.length;
      await this.updateProgress({
        $inc: { pagesVisited: 1, itemsFound: rawListings.length },
        $set: { currentMessage: `Processing page ${pageNumber}` }
      });

      for (const raw of rawListings) {
        try {
          const detailed = await this.parseListingDetails(raw);
          const normalised = this.normaliseListing(detailed);
          this.validateListing(normalised);
          await this.saveListing(normalised);
        } catch (error) {
          await this.log('warning', `${raw?.title || 'Unknown listing'}: ${error.message}`);
        }
      }

      pageUrl = await this.getNextPageUrl(response.data, pageUrl, pageNumber);
    }

    return { counters: this.counters, warnings: this.warnings };
  }
}
