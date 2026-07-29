import { StaticHtmlScraper } from './adapters/StaticHtmlScraper.js';
import { PuppeteerScraper } from './adapters/PuppeteerScraper.js';
import { ApiScraper } from './adapters/ApiScraper.js';
import { RssScraper } from './adapters/RssScraper.js';

/**
 * Selects the scraper implementation for a source. The technical scraping
 * method lives on `source.adapter` (static_html | javascript | api | rss) -
 * kept separate from `source.sourceType`, which already classifies *why* a
 * source is scraped (company careers page, public API, RSS, public board)
 * for terms-of-service/admin purposes. Both fields come from MongoDB.
 */
export function createScraper(source, jobId) {
  switch (source.adapter) {
    case 'static_html':
      return new StaticHtmlScraper(source, jobId);
    case 'javascript':
      return new PuppeteerScraper(source, jobId);
    case 'api':
      return new ApiScraper(source, jobId);
    case 'rss':
      return new RssScraper(source, jobId);
    default:
      throw new Error(`Unsupported scraper type: ${source.adapter}`);
  }
}
