import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
import { fail } from './utils/http.js';

export const app = express();
app.set('trust proxy', 1);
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

app.get('/api/health', (_req, res) => res.json({ success: true, data: { service: 'Internly API', status: 'healthy', timestamp: new Date().toISOString() } }));
// Self-hosted static fixture used only as a locally-owned, permitted scrape target for
// development/demo purposes - never a substitute for scraping a real third-party site.
app.use('/mock', express.static(path.join(path.dirname(fileURLToPath(import.meta.url)), 'mock_pages')));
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
  await mongoose.connect(config.mongoUri);
  startDevelopmentScheduler();
  return app.listen(config.port, config.host, () => console.log(`Internly API running on http://${config.host}:${config.port}`));
}

if (process.env.NODE_ENV !== 'test') start().catch(error => { console.error('Startup failed:', error); process.exitCode = 1; });
