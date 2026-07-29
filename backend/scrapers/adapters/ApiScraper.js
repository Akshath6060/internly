import { BaseScraper } from '../BaseScraper.js';

const getByPath = (obj, path) => path?.split('.').reduce((value, key) => (value == null ? undefined : value[key]), obj);
const selectorFor = (source, key) => (source.selectors?.get ? source.selectors.get(key) : source.selectors?.[key]);

/**
 * For sources with an official public JSON API. `selectors.resultsPath`
 * points at the array of listings in the response; the remaining
 * selectors are dot-paths into each item, e.g. selectors.title = "role.title".
 */
export class ApiScraper extends BaseScraper {
  parseListings(payload) {
    const results = selectorFor(this.source, 'resultsPath') ? getByPath(payload, selectorFor(this.source, 'resultsPath')) : payload;
    if (!Array.isArray(results)) throw new Error('API response did not contain an array of listings at the configured resultsPath');

    return results.map(item => ({
      title: getByPath(item, selectorFor(this.source, 'title')) ?? '',
      companyName: getByPath(item, selectorFor(this.source, 'company')) ?? this.source.name,
      location: getByPath(item, selectorFor(this.source, 'location')) ?? '',
      workMode: getByPath(item, selectorFor(this.source, 'workMode')) ?? '',
      duration: getByPath(item, selectorFor(this.source, 'duration')) ?? '',
      stipend: getByPath(item, selectorFor(this.source, 'stipend')),
      description: getByPath(item, selectorFor(this.source, 'description')) ?? '',
      requiredSkills: getByPath(item, selectorFor(this.source, 'skills')) || [],
      applicationUrl: getByPath(item, selectorFor(this.source, 'applicationUrl')),
      externalId: getByPath(item, selectorFor(this.source, 'externalId')) ?? getByPath(item, 'id'),
      sourceUrl: this.source.baseUrl,
      applicationDeadline: getByPath(item, selectorFor(this.source, 'deadline')),
      publishedAt: getByPath(item, selectorFor(this.source, 'publishedAt'))
    }));
  }

  async getNextPageUrl(_pageContent, _currentUrl, pageNumber) {
    if (this.source.pagination?.type !== 'page_param') return null;
    const url = new URL(this.source.listingUrl || this.source.baseUrl);
    url.searchParams.set(this.source.pagination.pageParam || 'page', String(pageNumber + 1));
    return url.toString();
  }
}
