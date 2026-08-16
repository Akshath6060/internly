import test from 'node:test';
import assert from 'node:assert/strict';
import { createScraper } from '../scrapers/scraperFactory.js';
import { GreenhouseSourceAdapter, decodeGreenhouseContent, toRawListing as greenhouseListing } from '../scrapers/adapters/GreenhouseSourceAdapter.js';
import { LeverSourceAdapter, toRawListing as leverListing } from '../scrapers/adapters/LeverSourceAdapter.js';
import { AshbySourceAdapter, toRawListing as ashbyListing } from '../scrapers/adapters/AshbySourceAdapter.js';
import { SmartRecruitersSourceAdapter } from '../scrapers/adapters/SmartRecruitersSourceAdapter.js';
import { LinkedInSourceAdapter, buildLinkedInReference } from '../scrapers/adapters/LinkedInSourceAdapter.js';
import { IndeedSourceAdapter } from '../scrapers/adapters/IndeedSourceAdapter.js';
import { InternshalaSourceAdapter } from '../scrapers/adapters/InternshalaSourceAdapter.js';
import { SourceBlockedError } from '../scrapers/errors.js';

const source = overrides => ({
  name: 'Test Source', baseUrl: 'https://example.com', sourceType: 'greenhouse',
  isEnabled: true, integrationStatus: 'available', robotsTxtAllowed: true, termsReviewed: true,
  requestDelayMs: 1500, query: { internshipOnly: true, maxResults: 100 }, headers: {}, ...overrides
});

test('factory resolves every adapter, including the compliance-gated ones', () => {
  const cases = [
    ['greenhouse', GreenhouseSourceAdapter], ['lever', LeverSourceAdapter],
    ['ashby', AshbySourceAdapter], ['smartrecruiters', SmartRecruitersSourceAdapter],
    ['linkedin', LinkedInSourceAdapter], ['indeed', IndeedSourceAdapter],
    ['internshala', InternshalaSourceAdapter]
  ];
  for (const [adapter, Expected] of cases) {
    assert.ok(createScraper(source({ adapter }), 'job-1') instanceof Expected, adapter);
  }
});

test('Greenhouse builds the documented public endpoint and requests full content', () => {
  const scraper = new GreenhouseSourceAdapter(source({ adapter: 'greenhouse', boardToken: 'stripe' }), null);
  assert.equal(scraper.getStartUrl(), 'https://boards-api.greenhouse.io/v1/boards/stripe/jobs?content=true');
});

test('Greenhouse content is entity-decoded before the normaliser strips tags', () => {
  // Greenhouse double-encodes: the field holds HTML whose angle brackets are escaped.
  assert.equal(decodeGreenhouseContent('&lt;p&gt;Build things&lt;/p&gt;'), '<p>Build things</p>');
});

test('Greenhouse mapping prefers the fully qualified office location', () => {
  const raw = greenhouseListing({
    id: 8031833, title: 'Software Engineer, Intern', company_name: 'Stripe',
    location: { name: 'Bengaluru' },
    offices: [{ location: 'Bengaluru, Karnataka, India' }],
    absolute_url: 'https://stripe.com/jobs/search?gh_jid=8031833',
    content: '&lt;p&gt;Join us&lt;/p&gt;', first_published: '2026-07-10T01:33:52-04:00'
  }, source({ companyDomain: 'stripe.com' }));

  assert.equal(raw.location, 'Bengaluru, Karnataka, India');
  assert.equal(raw.externalId, '8031833');
  assert.equal(raw.applicationUrl, 'https://stripe.com/jobs/search?gh_jid=8031833');
  // Greenhouse publishes no structured skills; none are invented.
  assert.deepEqual(raw.requiredSkills, []);
});

test('Lever refuses to run below the Crawl-delay: 1 its robots.txt publishes', async () => {
  const scraper = new LeverSourceAdapter(source({ adapter: 'lever', companySlug: 'hevodata', requestDelayMs: 200 }), null);
  await assert.rejects(() => scraper.preflight(), error => error instanceof SourceBlockedError && /Crawl-delay/.test(error.message));
});

test('Lever maps commitment to employment type so interns are classified structurally', () => {
  const raw = leverListing({
    id: 'abc', text: 'UX Design Intern', hostedUrl: 'https://jobs.lever.co/hevodata/abc',
    categories: { commitment: 'Internship', location: 'Bangalore, India', department: 'Engineering' },
    descriptionPlain: 'Design things', createdAt: '1783504077452', workplaceType: 'onsite'
  }, source({ name: 'Hevo Data Careers' }));

  assert.equal(raw.employmentType, 'Internship');
  assert.equal(raw.location, 'Bangalore, India');
  assert.equal(raw.applicationUrl, 'https://jobs.lever.co/hevodata/abc');
  assert.equal(new Date(raw.publishedAt).getFullYear(), 2026);
});

test('Ashby drops postings the employer has unpublished', () => {
  const scraper = new AshbySourceAdapter(source({ adapter: 'ashby', companySlug: 'cohere' }), null);
  const parsed = scraper.parseListings({
    jobs: [
      { id: '1', title: 'SWE Intern', isListed: true, jobUrl: 'https://jobs.ashbyhq.com/cohere/1' },
      { id: '2', title: 'Hidden Intern', isListed: false, jobUrl: 'https://jobs.ashbyhq.com/cohere/2' }
    ]
  });
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].externalId, '1');
});

test('Ashby merges secondary locations into one location string', () => {
  const raw = ashbyListing({
    id: 'x', title: 'SWE Intern', location: 'Canada',
    secondaryLocations: [{ location: 'United States' }], employmentType: 'Intern',
    jobUrl: 'https://jobs.ashbyhq.com/cohere/x', isRemote: true
  }, source({ name: 'Cohere Careers' }));
  assert.equal(raw.location, 'Canada; United States');
  assert.equal(raw.isRemote, true);
});

// The three portal adapters must refuse even when the stored source document claims
// the integration is available - the compliance decision lives in the adapter.
test('Internshala refuses to collect: robots.txt and terms both disallow it', async () => {
  const scraper = new InternshalaSourceAdapter(source({ adapter: 'internshala', integrationStatus: 'available' }), null);
  await assert.rejects(() => scraper.preflight(), error =>
    error instanceof SourceBlockedError && error.integrationStatus === 'restricted' && /data mining/i.test(error.message));
});

test('Indeed reports no permitted job-search interface rather than scraping', async () => {
  const scraper = new IndeedSourceAdapter(source({ adapter: 'indeed', integrationStatus: 'available' }), null);
  await assert.rejects(() => scraper.preflight(), error =>
    error instanceof SourceBlockedError && /No permitted programmatic job-search interface/i.test(error.message));
});

test('LinkedIn requires explicit authorization, not merely credentials', () => {
  const withoutAnything = LinkedInSourceAdapter.describeAvailableMethod({ clientId: '', clientSecret: '', accessToken: '', jobSearchAuthorized: false });
  assert.equal(withoutAnything.available, false);
  assert.equal(withoutAnything.integrationStatus, 'requires_credentials');

  // Credentials alone must not unlock job-search retrieval.
  const credentialsOnly = LinkedInSourceAdapter.describeAvailableMethod({ clientId: 'a', clientSecret: 'b', accessToken: 'c', jobSearchAuthorized: false });
  assert.equal(credentialsOnly.available, false);
  assert.match(credentialsOnly.message, /job-search API access is unavailable/i);

  const authorized = LinkedInSourceAdapter.describeAvailableMethod({ clientId: 'a', clientSecret: 'b', accessToken: 'c', jobSearchAuthorized: true });
  assert.equal(authorized.available, true);
});

test('LinkedIn blocks a scrape attempt when it is not authorized', async () => {
  const scraper = new LinkedInSourceAdapter(source({ adapter: 'linkedin', integrationStatus: 'available' }), null);
  await assert.rejects(() => scraper.preflight(), error => error instanceof SourceBlockedError);
});

test('LinkedIn URLs are kept as references only, and non-LinkedIn URLs are ignored', () => {
  assert.deepEqual(buildLinkedInReference('https://www.linkedin.com/jobs/view/123'),
    { source: 'linkedin', url: 'https://www.linkedin.com/jobs/view/123' });
  assert.equal(buildLinkedInReference('https://example.com/jobs/1'), null);
  assert.equal(buildLinkedInReference(''), null);
});

test('no adapter ships a browser-based login or CAPTCHA path for a restricted portal', async () => {
  // Guards the core constraint: the gated adapters must never gain a scraping route.
  const files = ['LinkedInSourceAdapter.js', 'IndeedSourceAdapter.js', 'InternshalaSourceAdapter.js'];
  const { readFile } = await import('node:fs/promises');
  for (const file of files) {
    const source = await readFile(new URL(`../scrapers/adapters/${file}`, import.meta.url), 'utf8');
    // Comments are stripped first: these files deliberately *name* Puppeteer, login
    // and CAPTCHA in their headers to document why no such path exists. Only
    // executable code is scanned.
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.equal(/puppeteer|playwright/i.test(code), false, `${file} must not use a headless browser`);
    assert.equal(/\bsetCookie\b|document\.cookie|captcha/i.test(code), false, `${file} must not handle cookies or CAPTCHAs`);
    assert.equal(/\blogin\s*\(|signIn\s*\(|authenticate\s*\(/i.test(code), false, `${file} must not automate a login`);
  }
});
