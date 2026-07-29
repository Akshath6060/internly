import cron from 'node-cron';
import { ScrapeJob, ScrapeSource } from '../../models.js';
import { enqueueScrapeJob } from '../../queues/scraperQueue.js';

/** Hourly development scheduler: enqueues background jobs, never scrapes inline. */
export function startDevelopmentScheduler() {
  return cron.schedule('0 * * * *', async () => {
    const sources = await ScrapeSource.find({ isEnabled: true, robotsTxtAllowed: true, termsReviewed: true });
    for (const source of sources) {
      const alreadyRunning = await ScrapeJob.exists({ sourceId: source._id, status: { $in: ['queued', 'running'] } });
      if (alreadyRunning) continue;
      const job = await ScrapeJob.create({ sourceId: source._id });
      await enqueueScrapeJob({ scrapeJobId: job._id.toString(), sourceId: source._id.toString() })
        .catch(error => console.error(`Scheduled enqueue failed for ${source.name}:`, error.message));
    }
  });
}
