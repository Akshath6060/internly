import 'dotenv/config';

const requiredInProduction = ['MONGODB_URI', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];
if (process.env.NODE_ENV === 'production') {
  const missing = requiredInProduction.filter(name => !process.env[name]);
  if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
}

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4000),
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
  refreshDays: Number(process.env.REFRESH_TOKEN_DAYS || 7),
  aiServiceUrl: process.env.AI_SERVICE_URL || 'http://127.0.0.1:5000/api',
  isProduction: process.env.NODE_ENV === 'production',
  redis: {
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: Number(process.env.REDIS_PORT || 6379),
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
    requestTimeoutMs: Number(process.env.SCRAPER_REQUEST_TIMEOUT_MS || 15000),
    defaultDelayMs: Number(process.env.SCRAPER_DEFAULT_DELAY_MS || 2000),
    maxPages: Number(process.env.SCRAPER_MAX_PAGES || 10),
    maxConcurrentJobs: Number(process.env.SCRAPER_MAX_CONCURRENT_JOBS || 2)
  }
};
