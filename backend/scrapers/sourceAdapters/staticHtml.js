import * as cheerio from 'cheerio';
import { BaseScraper } from '../baseScraper.js';

export class StaticHtmlScraper extends BaseScraper {
  parseListings(html) {
    const $ = cheerio.load(html);
    const s = key => this.source.selectors.get?.(key) || this.source.selectors[key];
    const cards = $(s('card'));
    return cards.map((_index, element) => {
      const text = key => $(element).find(s(key)).first().text().trim();
      const attr = (key, name) => $(element).find(s(key)).first().attr(name);
      return {
        title: text('title'), companyName: text('company'), location: text('location'),
        workMode: text('workMode'), duration: text('duration'), stipend: text('stipend'),
        description: text('description'), requiredSkills: text('skills').split(',').filter(Boolean),
        applicationUrl: attr('applicationUrl', 'href') || text('applicationUrl'),
        externalId: $(element).attr('data-external-id'), sourceUrl: this.source.baseUrl,
        applicationDeadline: text('deadline')
      };
    }).get();
  }
}
