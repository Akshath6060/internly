import Parser from 'rss-parser';
import { BaseScraper } from '../BaseScraper.js';

const selectorFor = (source, key) => (source.selectors?.get ? source.selectors.get(key) : source.selectors?.[key]);

/** For sources that publish an RSS/Atom feed of internships. Single page, no pagination. */
export class RssScraper extends BaseScraper {
  async parseListings(xml) {
    const feed = await new Parser().parseString(xml);
    const companyPattern = selectorFor(this.source, 'companyPattern');
    const extractCompany = title => {
      if (!companyPattern) return this.source.name;
      const match = new RegExp(companyPattern).exec(title || '');
      return match?.[1]?.trim() || this.source.name;
    };

    return (feed.items || []).map(item => ({
      title: item.title || '',
      companyName: extractCompany(item.title),
      location: item.categories?.find(category => /remote|onsite|hybrid/i.test(category)) || '',
      workMode: item.categories?.join(' ') || '',
      duration: '',
      stipend: undefined,
      description: item.contentSnippet || item.content || item.summary || '',
      requiredSkills: [],
      applicationUrl: item.link,
      externalId: item.guid || item.id,
      sourceUrl: this.source.baseUrl,
      applicationDeadline: undefined,
      publishedAt: item.isoDate || item.pubDate
    }));
  }
}
