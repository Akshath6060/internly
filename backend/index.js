import express from 'express';
import mongoose from 'mongoose';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import mongoSanitize from 'express-mongo-sanitize';
import { config } from './config.js';
import { authRouter } from './routes/auth.js';
import { studentRouter } from './routes/student.js';
import { internshipsRouter } from './routes/internships.js';
import { adminRouter } from './routes/admin.js';
import { adminScraperRouter } from './routes/adminScraperRoutes.js';
import { startDevelopmentScheduler } from './scrapers/scheduler/index.js';
import { closeScraperQueue } from './queues/scraperQueue.js';
import { fail } from './utils/http.js';

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', config.isProduction ? 1 : false);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || config.frontendOrigins.includes(origin)) return callback(null, true);
    return callback(new Error(`Origin is not allowed: ${origin}`));
  },
  credentials: true
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(cookieParser());
app.use(mongoSanitize({ replaceWith: '_' }));
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false }));

app.get('/api/health/live', (_req, res) => res.json({ success: true, data: { status: 'live' } }));
app.get('/api/health/ready', (_req, res) => {
  const ready = mongoose.connection.readyState === 1;
  return res.status(ready ? 200 : 503).json({ success: ready, data: { status: ready ? 'ready' : 'not_ready' } });
});
app.get('/api/health', (_req, res) => res.json({ success: true, data: { service: 'Internly API', status: 'healthy', timestamp: new Date().toISOString() } }));
app.use('/api/auth', authRouter);
app.use('/api/student', studentRouter);
app.use('/api/internships', internshipsRouter);
app.use('/api/admin', adminRouter);
app.use('/api/admin', adminScraperRouter);
app.use((_req, res) => fail(res, 404, 'ROUTE_NOT_FOUND', 'The requested API route does not exist.'));
app.use((error, _req, res, _next) => {
  console.error(error);
  if (error.code === 11000) return fail(res, 409, 'DUPLICATE_RESOURCE', 'A record with this unique value already exists.');
  if (error.name === 'MulterError' || error.message?.includes('PDF and DOCX')) return fail(res, 422, 'INVALID_UPLOAD', error.message);
  return fail(res, 500, 'INTERNAL_ERROR', config.isProduction ? 'An unexpected error occurred.' : error.message);
});

export async function start() {
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 10000 });
  const scheduler = config.nodeEnv === 'development' ? startDevelopmentScheduler() : null;
  const server = app.listen(config.port, config.host, () => console.log(`Internly API listening on ${config.host}:${config.port}`));
  let shuttingDown = false;
  const shutdown = async signal => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received; shutting down.`);
    server.close(async error => {
      scheduler?.stop();
      await closeScraperQueue().catch(queueError => console.error('Queue shutdown failed:', queueError));
      await mongoose.disconnect().catch(databaseError => console.error('Database shutdown failed:', databaseError));
      process.exitCode = error ? 1 : 0;
    });
    setTimeout(() => { console.error('Graceful shutdown timed out.'); process.exit(1); }, 10000).unref();
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
  return server;
}

if (process.env.NODE_ENV !== 'test') start().catch(error => { console.error('Startup failed:', error); process.exitCode = 1; });
