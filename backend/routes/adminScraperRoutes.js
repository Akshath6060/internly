import { Router } from 'express';
import { authenticateUser, requireAdmin } from '../middleware/auth.js';
import { validateObjectId } from '../middleware/validate.js';
import { getScrapeJob, getScrapeJobLogs, runAllScrapers, runScraper, testSourceConnection } from '../controllers/adminScraperController.js';

export const adminScraperRouter = Router();
adminScraperRouter.use(authenticateUser, requireAdmin);

adminScraperRouter.post('/scrape-sources/run-all', runAllScrapers);
adminScraperRouter.post('/scrape-sources/:sourceId/run', validateObjectId('sourceId'), runScraper);
adminScraperRouter.post('/scrape-sources/:sourceId/test', validateObjectId('sourceId'), testSourceConnection);
adminScraperRouter.get('/scrape-jobs/:jobId', validateObjectId('jobId'), getScrapeJob);
adminScraperRouter.get('/scrape-jobs/:jobId/logs', validateObjectId('jobId'), getScrapeJobLogs);
