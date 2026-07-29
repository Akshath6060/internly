import cron from 'node-cron';
import { ScrapeSource } from '../../models.js';
import { runScraper } from '../baseScraper.js';

export function startDevelopmentScheduler() {
  return cron.schedule('0 * * * *', async () => {
    const sources = await ScrapeSource.find({ isEnabled: true, robotsTxtAllowed: true, termsReviewed: true });
    for (const source of sources) await runScraper(source).catch(error => console.error(`Scheduled scrape failed for ${source.name}:`, error.message));
  });
}
