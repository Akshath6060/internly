import { config } from '../../config.js';
import { BaseScraper } from '../BaseScraper.js';
import { parseHtmlListings, findNextHtmlPageUrl } from './StaticHtmlScraper.js';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * For pages whose listings only appear after client-side JavaScript runs.
 * Reuses the static-HTML selector-based parser against the rendered DOM,
 * so a source only needs `adapter: "javascript"` plus the same selectors.
 */
export class PuppeteerScraper extends BaseScraper {
  async initialise() {
    const puppeteer = (await import('puppeteer')).default;
    this.browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  }

  async fetchPage(pageUrl, attempt = 0) {
    await wait(this.source.requestDelayMs ?? config.scraper.defaultDelayMs);
    let page;
    try {
      page = await this.browser.newPage();
      await page.setUserAgent(config.scraper.userAgent);
      await page.goto(pageUrl, { waitUntil: 'networkidle2', timeout: config.scraper.requestTimeoutMs });
      const html = await page.content();
      return { data: html };
    } catch (error) {
      if (attempt < 2) {
        await wait(500 * 2 ** attempt);
        return this.fetchPage(pageUrl, attempt + 1);
      }
      throw error;
    } finally {
      if (page) await page.close().catch(() => {});
    }
  }

  parseListings(html) {
    return parseHtmlListings(html, this.source);
  }

  async getNextPageUrl(pageContent, currentUrl, pageNumber) {
    return findNextHtmlPageUrl(pageContent, this.source, currentUrl, pageNumber);
  }

  async cleanup() {
    if (this.browser) await this.browser.close().catch(() => {});
  }
}
