import { StaticHtmlScraper } from './adapters/StaticHtmlScraper.js';
import { PuppeteerScraper } from './adapters/PuppeteerScraper.js';
import { ApiScraper } from './adapters/ApiScraper.js';
import { RssScraper } from './adapters/RssScraper.js';
import { GreenhouseSourceAdapter } from './adapters/GreenhouseSourceAdapter.js';
import { LeverSourceAdapter } from './adapters/LeverSourceAdapter.js';
import { AshbySourceAdapter } from './adapters/AshbySourceAdapter.js';
import { SmartRecruitersSourceAdapter } from './adapters/SmartRecruitersSourceAdapter.js';
import { LinkedInSourceAdapter } from './adapters/LinkedInSourceAdapter.js';
import { IndeedSourceAdapter } from './adapters/IndeedSourceAdapter.js';
import { InternshalaSourceAdapter } from './adapters/InternshalaSourceAdapter.js';

/**
 * Selects the scraper implementation for a source. The technical scraping
 * method lives on `source.adapter` - kept separate from `source.sourceType`,
 * which classifies *why* a source is scraped (company careers page, ATS,
 * portal) for terms-of-service/admin purposes. Both fields come from MongoDB.
 *
 * The provider adapters (greenhouse/lever/ashby/smartrecruiters) talk to official
 * public job-board APIs. The portal adapters (linkedin/indeed/internshala) are
 * compliance-gated and refuse to run unless authorized - see each file's header.
 */
const ADAPTERS = {
  static_html: StaticHtmlScraper,
  javascript: PuppeteerScraper,
  api: ApiScraper,
  rss: RssScraper,
  greenhouse: GreenhouseSourceAdapter,
  lever: LeverSourceAdapter,
  ashby: AshbySourceAdapter,
  smartrecruiters: SmartRecruitersSourceAdapter,
  linkedin: LinkedInSourceAdapter,
  indeed: IndeedSourceAdapter,
  internshala: InternshalaSourceAdapter
};

export function createScraper(source, jobId) {
  const Adapter = ADAPTERS[source.adapter];
  if (!Adapter) throw new Error(`Unsupported scraper type: ${source.adapter}`);
  return new Adapter(source, jobId);
}
