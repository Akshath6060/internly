import test from 'node:test';
import assert from 'node:assert/strict';
import { createScraper } from '../scrapers/scraperFactory.js';
import { StaticHtmlScraper } from '../scrapers/adapters/StaticHtmlScraper.js';
import { PuppeteerScraper } from '../scrapers/adapters/PuppeteerScraper.js';
import { ApiScraper } from '../scrapers/adapters/ApiScraper.js';
import { RssScraper } from '../scrapers/adapters/RssScraper.js';

test('factory selects the adapter matching the source document', () => {
  assert.ok(createScraper({ adapter: 'static_html' }, 'job-1') instanceof StaticHtmlScraper);
  assert.ok(createScraper({ adapter: 'javascript' }, 'job-1') instanceof PuppeteerScraper);
  assert.ok(createScraper({ adapter: 'api' }, 'job-1') instanceof ApiScraper);
  assert.ok(createScraper({ adapter: 'rss' }, 'job-1') instanceof RssScraper);
});

test('factory rejects an unsupported adapter type', () => {
  assert.throws(() => createScraper({ adapter: 'carrier_pigeon' }, 'job-1'), /Unsupported scraper type/);
});
