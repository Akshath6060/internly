import mongoose from 'mongoose';
import { Worker } from 'bullmq';
import { config } from '../config.js';
import { SCRAPE_QUEUE_NAME } from '../queues/scraperQueue.js';
import { executeScrapeJob } from '../services/scraperService.js';

const connection = {
  host: config.redis.host,
  port: config.redis.port,
  password: config.redis.password,
  tls: config.redis.tls ? {} : undefined,
  maxRetriesPerRequest: null
};

await mongoose.connect(config.mongoUri);
console.log(`Scraper worker connected to MongoDB at ${config.mongoUri}`);

const worker = new Worker(
  SCRAPE_QUEUE_NAME,
  async job => {
    console.log(`Worker picked up job ${job.id} (scrapeJobId=${job.data.scrapeJobId})`);
    return executeScrapeJob(job.data.scrapeJobId);
  },
  { connection, concurrency: config.scraper.maxConcurrentJobs }
);

worker.on('completed', job => console.log(`Scrape job ${job.id} finished`));
worker.on('failed', (job, error) => console.error(`Scrape job ${job?.id} failed:`, error.message));

console.log(`Scraper worker listening on queue "${SCRAPE_QUEUE_NAME}" (concurrency ${config.scraper.maxConcurrentJobs})`);

process.on('SIGTERM', async () => { await worker.close(); await mongoose.disconnect(); process.exit(0); });
process.on('SIGINT', async () => { await worker.close(); await mongoose.disconnect(); process.exit(0); });
