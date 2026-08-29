import { Queue } from 'bullmq';
import { config } from '../config.js';

export const SCRAPE_QUEUE_NAME = 'scrape-source';

const connection = {
  host: config.redis.host,
  port: config.redis.port,
  password: config.redis.password,
  tls: config.redis.tls ? {} : undefined,
  maxRetriesPerRequest: null
};

// Lazily instantiated: importing this module (e.g. from unit tests that only
// exercise pure functions) must not open a Redis connection as a side effect.
let queue;
export function getScraperQueue() {
  if (!queue) queue = new Queue(SCRAPE_QUEUE_NAME, { connection });
  return queue;
}

export async function closeScraperQueue() {
  if (!queue) return;
  await queue.close();
  queue = undefined;
}

/** Enqueues a durable background scrape job. Survives page refreshes, logout, and browser close. */
export async function enqueueScrapeJob({ scrapeJobId, sourceId, triggeredBy }) {
  return getScraperQueue().add(
    'scrape-source',
    { scrapeJobId, sourceId, triggeredBy },
    {
      jobId: scrapeJobId,
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: false,
      removeOnFail: false
    }
  );
}
