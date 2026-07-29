import axios from 'axios';
import { Internship, ScrapeJob } from '../models.js';
import { findDuplicate } from './deduplication/index.js';
import { normalizeListing } from './normalizers/listingNormalizer.js';
import { verifyInternship } from '../services/verificationService.js';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export class BaseScraper {
  constructor(source, job) { this.source = source; this.job = job; }
  log(level, message) { this.job.logs.push({ level, message }); }
  async fetchPage(url, attempt = 0) {
    try {
      await wait(this.source.requestDelayMs);
      return await axios.get(url, { timeout: 15000, maxRedirects: 4, headers: { 'User-Agent': 'InternlyResearchBot/1.0 (+contact configured by operator)', ...Object.fromEntries(this.source.headers || []) } });
    } catch (error) {
      if (attempt < 2 && (!error.response || error.response.status >= 500)) { await wait(500 * (2 ** attempt)); return this.fetchPage(url, attempt + 1); }
      throw error;
    }
  }
  parseListings() { throw new Error('parseListings must be implemented by a source adapter'); }
  async parseDetails(listing) { return listing; }
  normalizeListing(raw) { return normalizeListing(raw, this.source); }
  validateListing(listing) {
    if (!listing.title || !listing.companyName || !listing.description || !listing.applicationUrl) throw new Error('Listing is missing required fields or has an unsafe application URL');
    return listing;
  }
  async saveListing(listing) {
    const duplicate = await findDuplicate(listing);
    if (duplicate) {
      duplicate.lastSeenAt = new Date(); await duplicate.save(); this.job.duplicatesFound += 1; this.job.itemsUpdated += 1; return duplicate;
    }
    const verification = await verifyInternship(listing);
    Object.assign(listing, verification);
    if (verification.verificationStatus === 'flagged') this.job.itemsFlagged += 1;
    const saved = await Internship.create(listing); this.job.itemsInserted += 1; return saved;
  }
  async run() {
    this.job.status = 'running'; this.job.startedAt = new Date(); await this.job.save();
    try {
      const response = await this.fetchPage(this.source.baseUrl);
      this.job.pagesVisited += 1;
      const rawListings = await this.parseListings(response.data);
      this.job.itemsFound += rawListings.length;
      for (const raw of rawListings) {
        try { await this.saveListing(this.validateListing(this.normalizeListing(await this.parseDetails(raw)))); }
        catch (error) { this.log('warning', `${raw.title || 'Unknown listing'}: ${error.message}`); }
      }
      this.job.status = this.job.logs.some(log => log.level === 'warning') ? 'partially_completed' : 'completed';
      this.source.lastSuccessfulRun = new Date(); this.source.failureCount = 0;
    } catch (error) {
      this.job.status = 'failed'; this.job.errorMessage = error.message; this.log('error', error.message);
      this.source.lastFailedRun = new Date(); this.source.failureCount += 1;
    }
    this.job.completedAt = new Date(); await Promise.all([this.job.save(), this.source.save()]); return this.job;
  }
}

export async function runScraper(source, triggeredBy) {
  if (!source.isEnabled || !source.robotsTxtChecked || !source.robotsTxtAllowed || !source.termsReviewed) throw new Error('Source is disabled or awaiting robots.txt/terms review.');
  const job = await ScrapeJob.create({ sourceId: source._id, triggeredBy });
  const { StaticHtmlScraper } = await import('./sourceAdapters/staticHtml.js');
  return new StaticHtmlScraper(source, job).run();
}
