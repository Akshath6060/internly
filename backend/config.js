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
  scraper: {
    userAgent: process.env.SCRAPER_USER_AGENT || 'InternlyAcademicProject/1.0',
    requestTimeoutMs: Number(process.env.SCRAPER_REQUEST_TIMEOUT_MS || 15000),
    defaultDelayMs: Number(process.env.SCRAPER_DEFAULT_DELAY_MS || 2000),
    maxPages: Number(process.env.SCRAPER_MAX_PAGES || 10),
    maxConcurrentJobs: Number(process.env.SCRAPER_MAX_CONCURRENT_JOBS || 2)
  }
};
