import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { config } from '../config.js';
import { ScrapeSource } from '../models.js';

/**
 * Seeds Internly's real internship sources.
 *
 * Every entry records the robots.txt and terms-of-service check that was actually
 * performed against the live site, and its integrationStatus reflects the outcome.
 * Sources that failed those checks are seeded DISABLED and restricted rather than
 * omitted, so the admin console shows the honest reason instead of hiding them.
 *
 * Compliance checks were performed on 2026-08-16.
 */

// Admin-configurable defaults (sections 14 and 15). Keywords span the technical and
// non-technical tracks Internly serves; locations cover India plus remote, and are
// edited from the admin console rather than hard-coded to one city.
const DEFAULT_QUERY = {
  keywords: [],
  locations: [],
  remoteOnly: false,
  minimumStipend: null,
  internshipOnly: true,
  maxResults: 100
};

export const DEFAULT_KEYWORDS = [
  'software', 'computer science', 'engineering', 'ai', 'artificial intelligence',
  'machine learning', 'data science', 'data', 'web development', 'frontend', 'backend',
  'full stack', 'cybersecurity', 'security', 'cloud', 'devops', 'mobile', 'android', 'ios',
  'ui', 'ux', 'design', 'product', 'business', 'marketing', 'finance', 'analytics'
];

export const DEFAULT_LOCATIONS = [
  'India', 'Remote', 'Kerala', 'Kozhikode', 'Bengaluru', 'Bangalore',
  'Hyderabad', 'Chennai', 'Mumbai', 'Delhi', 'NCR', 'Gurgaon', 'Noida', 'Pune'
];

/** Greenhouse Job Board API - official, public, unauthenticated GET. */
const greenhouse = (name, boardToken, { companyName, careersUrl, companyDomain }) => ({
  name,
  baseUrl: `https://boards-api.greenhouse.io/v1/boards/${boardToken}/jobs`,
  sourceType: 'greenhouse',
  adapter: 'greenhouse',
  boardToken,
  companyName,
  careersUrl,
  companyDomain,
  isEnabled: true,
  integrationStatus: 'available',
  integrationMessage: 'Greenhouse Job Board API (official public endpoint, no authentication required).',
  robotsTxtChecked: true,
  robotsTxtAllowed: true,
  robotsTxtNote: 'boards-api.greenhouse.io/robots.txt disallows only /embed/; /v1/boards/ is permitted.',
  termsReviewed: true,
  termsNote: 'developers.greenhouse.io/job-board.html documents this API as public job-board data intended for third-party career sites.',
  requestDelayMs: 1500,
  maxPages: 1,
  pagination: { type: 'none', maxPages: 1 },
  query: { ...DEFAULT_QUERY }
});

/** Lever postings API - public, Crawl-delay: 1 honoured by requestDelayMs. */
const lever = (name, companySlug, { companyName, careersUrl, companyDomain }) => ({
  name,
  baseUrl: `https://api.lever.co/v0/postings/${companySlug}`,
  sourceType: 'lever',
  adapter: 'lever',
  companySlug,
  companyName,
  careersUrl,
  companyDomain,
  isEnabled: true,
  integrationStatus: 'available',
  integrationMessage: 'Lever public postings API (official public endpoint, no authentication required).',
  robotsTxtChecked: true,
  robotsTxtAllowed: true,
  robotsTxtNote: 'api.lever.co/robots.txt is "User-agent: * / Allow: / / Crawl-delay: 1"; requestDelayMs is set to 1500ms.',
  termsReviewed: true,
  termsNote: 'Documented public postings endpoint used by Lever customers to render their own job boards.',
  requestDelayMs: 1500,
  maxPages: 1,
  pagination: { type: 'none', maxPages: 1 },
  query: { ...DEFAULT_QUERY }
});

/** Ashby public job posting API - official, documented, unauthenticated. */
const ashby = (name, companySlug, { companyName, careersUrl, companyDomain }) => ({
  name,
  baseUrl: `https://api.ashbyhq.com/posting-api/job-board/${companySlug}`,
  sourceType: 'ashby',
  adapter: 'ashby',
  companySlug,
  companyName,
  careersUrl,
  companyDomain,
  isEnabled: true,
  integrationStatus: 'available',
  integrationMessage: 'Ashby public job posting API (official documented endpoint, no authentication required).',
  robotsTxtChecked: true,
  robotsTxtAllowed: true,
  robotsTxtNote: 'api.ashbyhq.com serves no robots.txt (401), so no crawl directive applies; the endpoint is officially documented as public.',
  termsReviewed: true,
  termsNote: 'developers.ashbyhq.com documents the posting API for building custom job boards.',
  requestDelayMs: 1500,
  maxPages: 1,
  pagination: { type: 'none', maxPages: 1 },
  query: { ...DEFAULT_QUERY }
});

export const sources = [
  // --- Greenhouse boards (verified live, contain current internships) ---
  greenhouse('Stripe Careers', 'stripe', { companyName: 'Stripe', careersUrl: 'https://stripe.com/jobs', companyDomain: 'stripe.com' }),
  greenhouse('Cloudflare Careers', 'cloudflare', { companyName: 'Cloudflare', careersUrl: 'https://www.cloudflare.com/careers/', companyDomain: 'cloudflare.com' }),
  greenhouse('Databricks Careers', 'databricks', { companyName: 'Databricks', careersUrl: 'https://www.databricks.com/company/careers', companyDomain: 'databricks.com' }),
  greenhouse('Figma Careers', 'figma', { companyName: 'Figma', careersUrl: 'https://www.figma.com/careers/', companyDomain: 'figma.com' }),
  greenhouse('Postman Careers', 'postman', { companyName: 'Postman', careersUrl: 'https://www.postman.com/company/careers/', companyDomain: 'postman.com' }),

  // --- Lever boards (verified live; Hevo Data and Meesho carry India internships) ---
  lever('Hevo Data Careers', 'hevodata', { companyName: 'Hevo Data', careersUrl: 'https://hevodata.com/careers/', companyDomain: 'hevodata.com' }),
  lever('Meesho Careers', 'meesho', { companyName: 'Meesho', careersUrl: 'https://www.meesho.io/jobs', companyDomain: 'meesho.com' }),
  lever('Palantir Careers', 'palantir', { companyName: 'Palantir', careersUrl: 'https://www.palantir.com/careers/', companyDomain: 'palantir.com' }),

  // --- Ashby boards (verified live) ---
  ashby('Cohere Careers', 'cohere', { companyName: 'Cohere', careersUrl: 'https://cohere.com/careers', companyDomain: 'cohere.com' }),
  ashby('Notion Careers', 'notion', { companyName: 'Notion', careersUrl: 'https://www.notion.so/careers', companyDomain: 'notion.so' }),
  ashby('Ramp Careers', 'ramp', { companyName: 'Ramp', careersUrl: 'https://ramp.com/careers', companyDomain: 'ramp.com' }),

  // --- Restricted / credential-gated sources -------------------------------
  // Seeded so the admin console reports their real status instead of omitting them.
  {
    name: 'Internshala',
    baseUrl: 'https://internshala.com',
    careersUrl: 'https://internshala.com/internships',
    sourceType: 'internshala',
    adapter: 'internshala',
    isEnabled: false,
    integrationStatus: 'restricted',
    integrationMessage: 'Automated collection is not permitted. robots.txt disallows /internship/details/, '
      + '/internship/search/, /job/search/, /api/ and all query-string URLs for general agents, and the terms '
      + 'prohibit "data mining or similar data gathering or extraction methods". No public API or feed is offered.',
    robotsTxtChecked: true,
    robotsTxtAllowed: false,
    robotsTxtNote: 'Disallow: /internship/details/, /internship/search/, /job/search/, /api/, /*?* (User-agent: *).',
    termsReviewed: true,
    termsNote: 'internshala.com/terms prohibits data mining, extraction, and automated access by bots/spiders/scripts.',
    requestDelayMs: 5000,
    query: { ...DEFAULT_QUERY }
  },
  {
    name: 'LinkedIn',
    baseUrl: 'https://www.linkedin.com',
    careersUrl: 'https://www.linkedin.com/jobs/',
    sourceType: 'linkedin_api',
    adapter: 'linkedin',
    isEnabled: false,
    requiresApiKey: true,
    integrationStatus: 'requires_credentials',
    integrationMessage: 'Authorized LinkedIn API access is required. robots.txt is "User-agent: * / Disallow: /" '
      + '(crawling requires whitelisting via whitelist-crawl@linkedin.com), and the Talent Solutions APIs cover '
      + 'posting and managing an employer\'s own jobs rather than retrieving public job-search results. '
      + 'Listings are collected from the employer\'s careers page or ATS instead, keeping LinkedIn as a reference.',
    robotsTxtChecked: true,
    robotsTxtAllowed: false,
    robotsTxtNote: 'User-agent: * / Disallow: / ; /jobs-guest/ and /api/jobPostings/jobs* explicitly disallowed.',
    termsReviewed: true,
    termsNote: 'LinkedIn User Agreement prohibits scraping and automated data extraction without written permission.',
    requestDelayMs: 5000,
    query: { ...DEFAULT_QUERY }
  },
  {
    name: 'Indeed',
    baseUrl: 'https://in.indeed.com',
    careersUrl: 'https://in.indeed.com/jobs',
    sourceType: 'indeed_api',
    adapter: 'indeed',
    isEnabled: false,
    requiresApiKey: true,
    integrationStatus: 'requires_credentials',
    integrationMessage: 'No permitted programmatic job-search interface available. robots.txt disallows /viewjob? '
      + 'and /jobs/IN/ for general agents, the public Publisher job-search API was retired, and the remaining '
      + 'documented APIs (Job Sync, Indeed Apply, Sponsored Jobs) are employer-side and partner-gated.',
    robotsTxtChecked: true,
    robotsTxtAllowed: false,
    robotsTxtNote: 'Disallow: /viewjob?, /jobs/IN/, /job/, /rss, /*&start= (User-agent: *).',
    termsReviewed: true,
    termsNote: 'docs.indeed.com developer agreement restricts API use to approved partners.',
    requestDelayMs: 5000,
    query: { ...DEFAULT_QUERY }
  },
  {
    name: 'SmartRecruiters',
    baseUrl: 'https://api.smartrecruiters.com/v1/companies',
    careersUrl: 'https://jobs.smartrecruiters.com',
    sourceType: 'smartrecruiters',
    adapter: 'smartrecruiters',
    companyIdentifier: '',
    isEnabled: false,
    integrationStatus: 'restricted',
    integrationMessage: 'The Posting API is public, but robots.txt on api.smartrecruiters.com grants automated '
      + 'access to LinkedInBot only and disallows every other agent ("User-agent: * / Disallow: /"). '
      + 'Enable only with written permission from SmartRecruiters.',
    robotsTxtChecked: true,
    robotsTxtAllowed: false,
    robotsTxtNote: 'User-agent: LinkedInBot Allow: /v1/companies/ ; User-agent: * Disallow: /.',
    termsReviewed: true,
    termsNote: 'Public posting API, but robots.txt restricts automated access to one named agent.',
    requestDelayMs: 2000,
    query: { ...DEFAULT_QUERY }
  }
];

async function seed() {
  await mongoose.connect(config.mongoUri);
  let created = 0;
  let updated = 0;

  for (const source of sources) {
    const existing = await ScrapeSource.findOne({ name: source.name });
    if (existing) {
      // Preserve the admin's own query tuning and enable/disable choices for
      // sources that are permitted; always refresh the compliance metadata.
      const { query, isEnabled, ...complianceAndConfig } = source;
      Object.assign(existing, complianceAndConfig);
      await existing.save();
      updated += 1;
    } else {
      await ScrapeSource.create(source);
      created += 1;
    }
  }

  const available = sources.filter(source => source.integrationStatus === 'available').length;
  const restricted = sources.length - available;
  console.log(`Seeded ${created} new and refreshed ${updated} existing scrape sources.`);
  console.log(`  ${available} available (Greenhouse/Lever/Ashby public job-board APIs)`);
  console.log(`  ${restricted} restricted or credential-gated (Internshala, LinkedIn, Indeed, SmartRecruiters) - seeded disabled with the reason recorded.`);
  await mongoose.disconnect();
}

// Only seed when run directly - tests import `sources` and must not touch MongoDB.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await seed();
}
