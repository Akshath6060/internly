import * as cheerio from 'cheerio';
import { BaseScraper } from '../BaseScraper.js';

const selectorFor = (source, key) => (source.selectors?.get ? source.selectors.get(key) : source.selectors?.[key]);

/** Extracts raw listing objects from a card-based static HTML job board using configured selectors. */
export function parseHtmlListings(html, source) {
  const $ = cheerio.load(html);
  const cardSelector = selectorFor(source, 'listingContainer') || selectorFor(source, 'card');
  if (!cardSelector) throw new Error('Source is missing a "listingContainer" (or "card") selector');

  return $(cardSelector).map((_index, element) => {
    const el = $(element);
    const text = key => { const sel = selectorFor(source, key); return sel ? el.find(sel).first().text().trim() : ''; };
    const attr = (key, name) => { const sel = selectorFor(source, key); return sel ? el.find(sel).first().attr(name) : undefined; };
    const linkSelector = selectorFor(source, 'detailLink') || selectorFor(source, 'applicationUrl');

    return {
      title: text('title'),
      companyName: text('company'),
      location: text('location'),
      workMode: text('workMode'),
      duration: text('duration'),
      stipend: text('stipend'),
      description: text('description'),
      requiredSkills: text('skills').split(',').map(s => s.trim()).filter(Boolean),
      applicationUrl: (linkSelector && el.find(linkSelector).first().attr('href')) || text('applicationUrl'),
      externalId: el.attr('data-external-id') || attr('externalId', 'data-id') || undefined,
      sourceUrl: source.baseUrl,
      applicationDeadline: text('deadline')
    };
  }).get();
}

/** Finds the next page URL per the source's configured pagination strategy. */
export function findNextHtmlPageUrl(html, source, currentUrl, pageNumber) {
  const pagination = source.pagination || {};
  if (pagination.type === 'page_param') {
    const url = new URL(source.listingUrl || source.baseUrl);
    url.searchParams.set(pagination.pageParam || 'page', String(pageNumber + 1));
    return url.toString();
  }
  if (pagination.type === 'next_button') {
    const $ = cheerio.load(html);
    const nextSelector = selectorFor(source, 'nextPage');
    if (!nextSelector) return null;
    const href = $(nextSelector).first().attr('href');
    if (!href) return null;
    try { return new URL(href, currentUrl).toString(); } catch { return null; }
  }
  return null;
}

export class StaticHtmlScraper extends BaseScraper {
  parseListings(html) {
    return parseHtmlListings(html, this.source);
  }

  async getNextPageUrl(pageContent, currentUrl, pageNumber) {
    return findNextHtmlPageUrl(pageContent, this.source, currentUrl, pageNumber);
  }
}
