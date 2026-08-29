import 'dotenv/config';

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';
const requiredInProduction = ['MONGODB_URI', 'FRONTEND_URLS', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];

function integer(name, fallback, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }
  return value;
}

function validateProductionEnvironment() {
  if (!isProduction) return;
  const missing = requiredInProduction.filter(name => !process.env[name]?.trim());
  if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  for (const name of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
    if (process.env[name].length < 32) throw new Error(`${name} must be at least 32 characters in production.`);
  }
  if (process.env.JWT_ACCESS_SECRET === process.env.JWT_REFRESH_SECRET) {
    throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different.');
  }
  const origins = process.env.FRONTEND_URLS.split(',').map(value => value.trim());
  if (origins.some(origin => !origin.startsWith('https://'))) {
    throw new Error('Every production FRONTEND_URLS origin must use HTTPS.');
  }
}

validateProductionEnvironment();

export const config = {
  nodeEnv,
  port: integer('PORT', 4000, { max: 65535 }),
  host: process.env.HOST || '127.0.0.1',
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/internly',
  frontendUrl: process.env.FRONTEND_URL || 'http://127.0.0.1:5173',
  frontendOrigins: [
    ...(process.env.FRONTEND_URLS || process.env.FRONTEND_URL || '').split(',').map(value => value.trim()).filter(Boolean),
    ...(process.env.NODE_ENV === 'production' ? [] : ['http://localhost:5173', 'http://127.0.0.1:5173'])
  ],
  accessSecret: process.env.JWT_ACCESS_SECRET || 'development-access-secret-change-me',
  refreshSecret: process.env.JWT_REFRESH_SECRET || 'development-refresh-secret-change-me',
  accessTtl: process.env.ACCESS_TOKEN_TTL || '15m',
  refreshDays: integer('REFRESH_TOKEN_DAYS', 7, { max: 90 }),
  aiServiceUrl: process.env.AI_SERVICE_URL || 'http://127.0.0.1:5000/api',
  isProduction,
  redis: {
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: integer('REDIS_PORT', 6379, { max: 65535 }),
    password: process.env.REDIS_PASSWORD || undefined,
    tls: process.env.REDIS_TLS === 'true'
  },
  // Third-party job-source credentials. All optional and all absent by default:
  // the matching adapter reports "authorization required" rather than falling back
  // to scraping when they are not set. Never hard-code values here.
  sources: {
    linkedin: {
      clientId: process.env.LINKEDIN_CLIENT_ID || '',
      clientSecret: process.env.LINKEDIN_CLIENT_SECRET || '',
      accessToken: process.env.LINKEDIN_ACCESS_TOKEN || '',
      // Must be set explicitly by an admin who holds written LinkedIn authorisation
      // covering job-search retrieval. Credentials alone are not permission.
      jobSearchAuthorized: process.env.LINKEDIN_JOB_SEARCH_AUTHORIZED === 'true'
    },
    indeed: {
      apiKey: process.env.INDEED_API_KEY || '',
      clientId: process.env.INDEED_CLIENT_ID || '',
      clientSecret: process.env.INDEED_CLIENT_SECRET || '',
      // Indeed's partner programme, not a public API. Set only with a signed agreement.
      jobSearchEndpoint: process.env.INDEED_JOB_SEARCH_ENDPOINT || ''
    },
    internshala: {
      // Set only if Internshala grants written permission or a partner endpoint.
      partnerEndpoint: process.env.INTERNSHALA_PARTNER_ENDPOINT || '',
      apiKey: process.env.INTERNSHALA_API_KEY || ''
    }
  },
  scraper: {
    userAgent: process.env.SCRAPER_USER_AGENT || 'InternlyAcademicProject/1.0',
    requestTimeoutMs: integer('SCRAPER_REQUEST_TIMEOUT_MS', 15000, { min: 1000, max: 120000 }),
    defaultDelayMs: integer('SCRAPER_DEFAULT_DELAY_MS', 2000, { min: 0, max: 60000 }),
    maxPages: integer('SCRAPER_MAX_PAGES', 10, { max: 100 }),
    maxConcurrentJobs: integer('SCRAPER_MAX_CONCURRENT_JOBS', 2, { max: 20 })
  }
};
