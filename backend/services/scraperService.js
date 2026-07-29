import { ScrapeJob, ScrapeJobLog, ScrapeSource } from '../models.js';
import { createScraper } from '../scrapers/scraperFactory.js';

/**
 * Decides the final job status from what was actually collected. Kept pure
 * and exported so it can be unit tested without a database or queue.
 * - Nothing usable inserted/updated -> failed.
 * - Usable data, but some listings hit errors along the way -> partially_completed.
 * - Usable data, zero errors -> completed.
 */
export function determineJobStatus({ itemsInserted, itemsUpdated, warnings }) {
  const collectedUsefulData = itemsInserted + itemsUpdated > 0;
  if (!collectedUsefulData) return 'failed';
  return warnings.length > 0 ? 'partially_completed' : 'completed';
}

/**
 * Runs one scrape job end to end. Called by the BullMQ worker, never
 * inline inside an HTTP request, so it keeps running after the admin
 * refreshes, closes the browser, or logs out.
 */
export async function executeScrapeJob(jobId) {
  let scraper;
  const job = await ScrapeJob.findById(jobId);
  if (!job) throw new Error('Scrape job not found');

  const source = await ScrapeSource.findById(job.sourceId);
  if (!source) throw new Error('Scrape source not found');

  await ScrapeJob.findByIdAndUpdate(jobId, { status: 'running', startedAt: new Date(), currentMessage: 'Initialising scraper' });
  await ScrapeJobLog.create({ jobId, level: 'info', message: `Starting ${source.adapter} scrape for "${source.name}"` });

  try {
    scraper = createScraper(source, jobId);
    await scraper.initialise();
    const { counters, warnings } = await scraper.run();

    const status = determineJobStatus({ itemsInserted: counters.itemsInserted, itemsUpdated: counters.itemsUpdated, warnings });
    const currentMessage = {
      completed: 'Scraping completed',
      partially_completed: 'Scraping completed with some errors',
      failed: 'Scraping failed to collect any usable listings'
    }[status];

    await ScrapeJob.findByIdAndUpdate(jobId, {
      status,
      completedAt: new Date(),
      currentMessage,
      ...(status === 'failed' ? { errorMessage: warnings.at(-1)?.message || 'No listings could be collected from this source.' } : {})
    });
    await ScrapeJobLog.create({ jobId, level: status === 'failed' ? 'error' : 'info', message: currentMessage });

    if (status === 'failed') { source.lastFailedRun = new Date(); source.failureCount += 1; }
    else { source.lastSuccessfulRun = new Date(); source.failureCount = 0; }
    await source.save();

    return { status, counters };
  } catch (error) {
    await ScrapeJob.findByIdAndUpdate(jobId, { status: 'failed', completedAt: new Date(), errorMessage: error.message, currentMessage: 'Scraping failed' });
    await ScrapeJobLog.create({ jobId, level: 'error', message: error.message }).catch(() => {});
    source.lastFailedRun = new Date();
    source.failureCount += 1;
    await source.save().catch(() => {});
    throw error;
  } finally {
    if (scraper) await scraper.cleanup().catch(() => {});
  }
}
