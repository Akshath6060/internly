import { ScrapeJob, ScrapeJobLog, ScrapeSource } from '../models.js';
import { createScraper } from '../scrapers/scraperFactory.js';
import { SourceBlockedError } from '../scrapers/errors.js';

/**
 * Decides the final job status from what was actually collected. Kept pure
 * and exported so it can be unit tested without a database or queue.
 * - Source returned no postings at all -> failed (we could not read it).
 * - Source returned postings but none were internships -> completed. A company
 *   board that currently has 104 open roles and no internships was read correctly;
 *   calling that a failure would misreport a working source as broken.
 * - Usable data, but some listings hit errors along the way -> partially_completed.
 * - Usable data, zero errors -> completed.
 */
export function determineJobStatus({ itemsInserted, itemsUpdated, warnings, postingsReturned = 0 }) {
  const collectedUsefulData = itemsInserted + itemsUpdated > 0;
  if (!collectedUsefulData && postingsReturned === 0) return 'failed';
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
    const { counters, warnings, postingsReturned = 0 } = await scraper.run();

    const status = determineJobStatus({ itemsInserted: counters.itemsInserted, itemsUpdated: counters.itemsUpdated, warnings, postingsReturned });
    const currentMessage = {
      completed: counters.itemsInserted + counters.itemsUpdated > 0
        ? `Scraping completed: ${postingsReturned} jobs returned, ${counters.itemsFound} internships detected`
        : `Scraping completed: ${postingsReturned} jobs returned, no internships currently match the configured filters`,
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
    // A blocked source was never contacted: robots.txt, the site's terms, or missing
    // credentials disallow it. That is a standing condition, not a transient fault,
    // so it is recorded as `blocked`, does not count as a failure against the source,
    // and is swallowed rather than rethrown so BullMQ does not retry it three times.
    if (error instanceof SourceBlockedError) {
      await ScrapeJob.findByIdAndUpdate(jobId, {
        status: 'blocked', completedAt: new Date(),
        errorMessage: error.message, currentMessage: 'Source is not available for automated collection'
      });
      await ScrapeJobLog.create({ jobId, level: 'warning', message: error.message }).catch(() => {});
      source.integrationStatus = error.integrationStatus;
      source.integrationMessage = error.message;
      await source.save().catch(() => {});
      return { status: 'blocked', integrationStatus: error.integrationStatus, message: error.message, counters: null };
    }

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
