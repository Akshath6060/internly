import axios from 'axios';
import { config } from '../config.js';
import { Internship, ScrapeJob, ScrapeJobLog } from '../models.js';
import { findDuplicateInternship } from '../services/internshipDeduplicationService.js';
import { verifyInternship } from '../services/internshipVerificationService.js';
import { normalizeListing } from './normalizers/internshipNormalizer.js';
import { validateListing as validateListingShape } from './validators/internshipValidator.js';
import { rejectionReason } from './utils/internshipClassifier.js';
import { isMoreCanonical, mergeExternalReferences, mergeSourceAttribution } from './utils/sourceAttribution.js';
import { SourceBlockedError } from './errors.js';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Shared scraping engine. Adapters (Greenhouse/Lever/Ashby/SmartRecruiters source
 * adapters, plus the generic StaticHtml/Puppeteer/Api/Rss ones) extend this and
 * implement parseListings() at a minimum. All progress is written to MongoDB as it
 * happens so the admin can poll live status - nothing is simulated on the frontend.
 */
export class BaseScraper {
  constructor(source, jobId) {
    this.source = source;
    this.jobId = jobId;
    this.counters = {
      pagesVisited: 0, itemsFound: 0, itemsInserted: 0,
      itemsUpdated: 0, duplicatesFound: 0, itemsFlagged: 0
    };
    // Reported separately from itemsFound so the admin log can say
    // "104 jobs returned, 7 internships detected" truthfully.
    this.postingsReturned = 0;
    this.filteredOut = 0;
    this.warnings = [];
  }

  /** Adapters override this to set up a browser, HTTP client, etc. */
  async initialise() {}

  /** Adapters override this to release resources (e.g. close a browser). */
  async cleanup() {}

  /**
   * Compliance gate, run before any network request. Adapters for sources that may
   * not be automated (LinkedIn, Indeed, Internshala) override this to throw
   * SourceBlockedError. The default honours the admin's stored review flags.
   */
  async preflight() {
    if (this.source.integrationStatus && this.source.integrationStatus !== 'available') {
      throw new SourceBlockedError(
        this.source.integrationMessage || `Source is marked "${this.source.integrationStatus}" and will not be contacted.`,
        { integrationStatus: this.source.integrationStatus }
      );
    }
    if (!this.source.robotsTxtAllowed || !this.source.termsReviewed) {
      throw new SourceBlockedError(
        'This source has not passed robots.txt and terms-of-service review.',
        { integrationStatus: 'restricted' }
      );
    }
  }

  /** The first URL to fetch. Provider adapters build this from their board handle. */
  getStartUrl() {
    return this.source.listingUrl || this.source.baseUrl;
  }

  async log(level, message, context) {
    this.warnings.push({ level, message });
    await ScrapeJobLog.create({ jobId: this.jobId, level, message, context }).catch(() => {});
  }

  /** Progress line that is shown to the admin but is not an error. */
  async info(message, context) {
    await ScrapeJobLog.create({ jobId: this.jobId, level: 'info', message, context }).catch(() => {});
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

  /**
   * Applies the admin's configured keyword/location/internship-only filters. Returns
   * the kept postings; rejects are counted and sampled into the log rather than being
   * dropped silently, so a board that returns 800 jobs and 2 internships says so.
   */
  filterPostings(rawListings) {
    const query = this.source.query || {};
    const kept = [];
    const reasons = new Map();

    for (const posting of rawListings) {
      const reason = rejectionReason(posting, query);
      if (reason) {
        this.filteredOut += 1;
        reasons.set(reason, (reasons.get(reason) || 0) + 1);
        continue;
      }
      kept.push(posting);
    }

    const limit = query.maxResults ?? 100;
    const limited = kept.slice(0, limit);
    if (kept.length > limited.length) {
      // Never truncate silently - the admin must be able to tell a capped run
      // apart from a run that genuinely found this many listings.
      this.warnings.push({
        level: 'warning',
        message: `maxResults=${limit} capped this source: ${kept.length} matching internships found, ${limited.length} processed.`
      });
    }
    this.lastFilterReasons = reasons;
    return limited;
  }

  /** Source attribution entry describing where this run collected the listing. */
  sourceAttributionEntry(listing) {
    return {
      name: this.source.name,
      type: this.source.sourceType,
      url: listing.sourceUrl || listing.applicationUrl || this.source.baseUrl
    };
  }

  async saveListing(listing) {
    const duplicate = await findDuplicateInternship(listing);
    if (duplicate) {
      // Same opening seen again - on this source or a different one. Keep a single
      // record and append the attribution rather than storing a second listing.
      duplicate.lastSeenAt = new Date();
      if (listing.description) duplicate.description = listing.description;
      if (listing.applicationDeadline) duplicate.applicationDeadline = listing.applicationDeadline;
      if (listing.stipend) duplicate.stipend = listing.stipend;

      duplicate.sources = mergeSourceAttribution(duplicate.sources, this.sourceAttributionEntry(listing));
      if (listing.externalReferences?.length) {
        duplicate.externalReferences = mergeExternalReferences(duplicate.externalReferences, listing.externalReferences);
      }
      // Promote the better application destination if this source is more canonical.
      if (isMoreCanonical(this.source.sourceType, duplicate.sources?.[0]?.type ?? 'public_board')) {
        if (listing.canonicalApplicationUrl) duplicate.canonicalApplicationUrl = listing.canonicalApplicationUrl;
      }
      await duplicate.save();

      this.counters.duplicatesFound += 1;
      this.counters.itemsUpdated += 1;
      await this.updateProgress({ $inc: { duplicatesFound: 1, itemsUpdated: 1 } });
      return { outcome: 'updated', internship: duplicate };
    }

    // The source is passed so verification can credit provenance: a listing read from
    // an employer's own reviewed ATS job-board API is stronger evidence than an
    // anonymous aggregator posting.
    const verification = await verifyInternship(listing, { checkDns: true, checkRedirects: true, source: this.source });
    const saved = await Internship.create({
      ...listing,
      sources: mergeSourceAttribution([], this.sourceAttributionEntry(listing)),
      ...verification,
      isActive: verification.verificationStatus !== 'rejected'
    });
    this.counters.itemsInserted += 1;
    const flagged = verification.verificationStatus === 'flagged' ? 1 : 0;
    if (flagged) this.counters.itemsFlagged += 1;
    await this.updateProgress({ $inc: { itemsInserted: 1, itemsFlagged: flagged } });
    return { outcome: 'inserted', internship: saved };
  }

  /**
   * Single real request against the source, parsed and filtered but never saved.
   * Backs the admin "Test Connection" button.
   */
  async probe({ sampleSize = 3 } = {}) {
    await this.preflight();
    const startUrl = this.getStartUrl();
    const response = await this.fetchPage(startUrl);
    const rawListings = (await this.parseListings(response.data)) || [];
    const matching = rawListings.filter(posting => !rejectionReason(posting, this.source.query || {}));

    const samples = [];
    for (const posting of matching.slice(0, sampleSize)) {
      try {
        const normalised = this.validateListing(this.normaliseListing(posting));
        samples.push({
          title: normalised.title,
          companyName: normalised.companyName,
          location: normalised.location,
          applicationUrl: normalised.applicationUrl
        });
      } catch (error) {
        this.warnings.push({ level: 'warning', message: `Sample listing failed validation: ${error.message}` });
      }
    }

    return {
      requestUrl: startUrl,
      responseStatus: response.status ?? 200,
      listingsDetected: rawListings.length,
      internshipsDetected: matching.length,
      samples
    };
  }

  /**
   * Runs the full page-by-page scrape. Returns a summary; the caller
   * (scraperService.executeScrapeJob) decides completed/partially_completed/
   * failed based on it. A single bad listing never aborts the job.
   */
  async run() {
    await this.preflight();

    const maxPages = Math.min(
      this.source.pagination?.maxPages || this.source.maxPages || 1,
      config.scraper.maxPages
    );
    let pageUrl = this.getStartUrl();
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
      if (pageNumber === 1) await this.info(`Connected to ${new URL(pageUrl).host} (HTTP ${response.status ?? 200})`);

      let rawListings;
      try {
        rawListings = (await this.parseListings(response.data)) || [];
      } catch (error) {
        await this.log('error', `Failed to parse page ${pageNumber}: ${error.message}`);
        break;
      }

      this.postingsReturned += rawListings.length;
      const listings = this.filterPostings(rawListings);
      await this.info(`Page ${pageNumber}: ${rawListings.length} jobs returned, ${listings.length} internships detected`);
      for (const [reason, count] of this.lastFilterReasons ?? []) {
        if (count > 0) await this.info(`Page ${pageNumber}: ${count} filtered out (${reason})`);
      }

      this.counters.pagesVisited += 1;
      this.counters.itemsFound += listings.length;
      await this.updateProgress({
        $inc: { pagesVisited: 1, itemsFound: listings.length },
        $set: { currentMessage: `Processing page ${pageNumber}` }
      });

      for (const raw of listings) {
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

    await this.info(
      `${this.counters.itemsInserted} inserted, ${this.counters.duplicatesFound} duplicate, ${this.counters.itemsFlagged} flagged for review`
    );
    return { counters: this.counters, warnings: this.warnings, postingsReturned: this.postingsReturned };
  }
}
