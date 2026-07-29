import mongoose from 'mongoose';
import { config } from '../config.js';
import { ScrapeSource } from '../models.js';

const sources = [
  {
    name: 'Example approved company careers source', baseUrl: 'https://example.com/careers',
    sourceType: 'company_careers', isEnabled: false, robotsTxtChecked: false,
    robotsTxtAllowed: false, termsReviewed: false, requestDelayMs: 2000, maxPages: 3,
    adapter: 'static_html', pagination: { type: 'none', maxPages: 3 },
    selectors: { card: '.job-card', title: '.job-title', company: '.company', location: '.location', workMode: '.work-mode', duration: '.duration', stipend: '.stipend', description: '.description', skills: '.skills', applicationUrl: 'a.apply', deadline: '.deadline' }
  }
];
await mongoose.connect(config.mongoUri);
for (const source of sources) await ScrapeSource.findOneAndUpdate({ name: source.name }, source, { upsert: true, runValidators: true });
console.log('Seeded disabled development source configuration. Review robots.txt and terms before enabling it.');
await mongoose.disconnect();
