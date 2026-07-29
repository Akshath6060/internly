import { AdminAuditLog, ScrapeJob, ScrapeSource } from '../models.js';
import { asyncHandler, created, fail, ok } from '../utils/http.js';
import { enqueueScrapeJob } from '../queues/scraperQueue.js';

const audit = (req, data) => AdminAuditLog.create({ adminId: req.user._id, ipAddress: req.ip, userAgent: req.get('user-agent'), ...data });

const ACTIVE_STATUSES = ['queued', 'running'];

/**
 * Pure eligibility check for running a source, kept separate from the
 * Mongo lookups so it can be unit tested with plain fixtures.
 */
export function describeSourceEligibility(source) {
  if (!source) return { ok: false, status: 404, code: 'NOT_FOUND', message: 'Scrape source not found.' };
  if (!source.isEnabled) return { ok: false, status: 409, code: 'SOURCE_DISABLED', message: 'This source is disabled and cannot be run.' };
  if (!source.robotsTxtAllowed || !source.termsReviewed) {
    return { ok: false, status: 409, code: 'SOURCE_NOT_APPROVED', message: 'This source is awaiting robots.txt and terms-of-service review before it can be scraped.' };
  }
  return { ok: true };
}

export function serializeJob(job) {
  return {
    jobId: job._id,
    sourceId: job.sourceId,
    status: job.status,
    currentMessage: job.currentMessage || null,
    pagesVisited: job.pagesVisited,
    itemsFound: job.itemsFound,
    itemsInserted: job.itemsInserted,
    itemsUpdated: job.itemsUpdated,
    duplicatesFound: job.duplicatesFound,
    itemsFlagged: job.itemsFlagged,
    startedAt: job.startedAt || null,
    completedAt: job.completedAt || null,
    errorMessage: job.errorMessage || null
  };
}

/** POST /api/admin/scrape-sources/:sourceId/run */
export const runScraper = asyncHandler(async (req, res) => {
  const source = await ScrapeSource.findById(req.params.sourceId);
  const eligibility = describeSourceEligibility(source);
  if (!eligibility.ok) return fail(res, eligibility.status, eligibility.code, eligibility.message);

  const activeJob = await ScrapeJob.findOne({ sourceId: source._id, status: { $in: ACTIVE_STATUSES } });
  if (activeJob) {
    return res.status(409).json({
      success: false,
      message: 'A scraper is already running for this source',
      data: { jobId: activeJob._id, status: activeJob.status }
    });
  }

  const scrapeJob = await ScrapeJob.create({
    sourceId: source._id, status: 'queued', triggeredBy: req.user._id,
    pagesVisited: 0, itemsFound: 0, itemsInserted: 0, itemsUpdated: 0, duplicatesFound: 0, itemsFlagged: 0
  });
  await enqueueScrapeJob({ scrapeJobId: scrapeJob._id.toString(), sourceId: source._id.toString(), triggeredBy: req.user._id.toString() });
  await audit(req, { action: 'scrape_source.run', entityType: 'ScrapeJob', entityId: scrapeJob._id, newValue: { sourceId: source._id, status: 'queued' } });

  return created(res, { jobId: scrapeJob._id, sourceId: source._id, status: 'queued' }, 'Scraping job queued successfully');
});

/** POST /api/admin/scrape-sources/run-all */
export const runAllScrapers = asyncHandler(async (req, res) => {
  const sources = await ScrapeSource.find({ isEnabled: true });
  const queued = [];
  const skipped = [];

  for (const source of sources) {
    if (!source.robotsTxtAllowed || !source.termsReviewed) {
      skipped.push({ sourceId: source._id, name: source.name, reason: 'pending_robots_or_terms_review' });
      continue;
    }
    const activeJob = await ScrapeJob.findOne({ sourceId: source._id, status: { $in: ACTIVE_STATUSES } });
    if (activeJob) {
      skipped.push({ sourceId: source._id, name: source.name, reason: 'already_running', jobId: activeJob._id });
      continue;
    }
    const scrapeJob = await ScrapeJob.create({
      sourceId: source._id, status: 'queued', triggeredBy: req.user._id,
      pagesVisited: 0, itemsFound: 0, itemsInserted: 0, itemsUpdated: 0, duplicatesFound: 0, itemsFlagged: 0
    });
    await enqueueScrapeJob({ scrapeJobId: scrapeJob._id.toString(), sourceId: source._id.toString(), triggeredBy: req.user._id.toString() });
    queued.push({ sourceId: source._id, name: source.name, jobId: scrapeJob._id });
  }

  await audit(req, { action: 'scrape_source.run_all', entityType: 'ScrapeJob', newValue: { queued: queued.length, skipped: skipped.length } });
  return created(res, { queued, skipped }, `Queued ${queued.length} scraper job(s); skipped ${skipped.length}.`);
});

/** GET /api/admin/scrape-jobs/:jobId */
export const getScrapeJob = asyncHandler(async (req, res) => {
  const job = await ScrapeJob.findById(req.params.jobId);
  if (!job) return fail(res, 404, 'NOT_FOUND', 'Scrape job not found.');
  return ok(res, serializeJob(job));
});
