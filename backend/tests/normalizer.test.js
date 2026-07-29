import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeListing, normalizeSkill, normalizeWorkMode, parseStipend, safeUrl } from '../scrapers/normalizers/internshipNormalizer.js';

test('normalizes skill aliases to canonical forms', () => {
  assert.equal(normalizeSkill('ReactJS'), 'react');
  assert.equal(normalizeSkill('NodeJS'), 'node.js');
  assert.equal(normalizeSkill('JS'), 'javascript');
  assert.equal(normalizeSkill('Mongo'), 'mongodb');
});

test('normalizes work-mode aliases to remote/hybrid/onsite', () => {
  assert.equal(normalizeWorkMode('WFH'), 'remote');
  assert.equal(normalizeWorkMode('Work from home'), 'remote');
  assert.equal(normalizeWorkMode('Remote working'), 'remote');
  assert.equal(normalizeWorkMode('Hybrid'), 'hybrid');
  assert.equal(normalizeWorkMode('On-site'), 'onsite');
});

test('normalizes stipends and rejects unsafe URLs', () => {
  assert.deepEqual(parseStipend('₹20k - ₹30k per month'), { minimum: 20000, maximum: 30000 });
  assert.equal(safeUrl('javascript:alert(1)', 'https://example.com'), null);
  assert.equal(safeUrl('data:text/html,<script>', 'https://example.com'), null);
});

test('content hash is deterministic and canonical URL strips tracking params', () => {
  const source = { name: 'Fixture source', baseUrl: 'https://example.com/jobs' };
  const raw = { title: 'React Intern', companyName: 'Example', description: '<p>Build UI</p>', location: 'Remote', requiredSkills: ['JS'], applicationUrl: '/apply/1?utm_source=linkedin&ref=abc' };
  const a = normalizeListing(raw, source);
  const b = normalizeListing(raw, source);
  assert.equal(a.contentHash, b.contentHash);
  assert.equal(a.canonicalApplicationUrl, 'https://example.com/apply/1');
});

test('missing optional fields become null or empty arrays, never invented', () => {
  const source = { name: 'Fixture source', baseUrl: 'https://example.com/jobs' };
  const listing = normalizeListing({ title: 'Intern', companyName: 'Example', applicationUrl: '/apply/2' }, source);
  assert.equal(listing.duration, null);
  assert.equal(listing.companyWebsite, null);
  assert.deepEqual(listing.responsibilities, []);
  assert.deepEqual(listing.preferredSkills, []);
  assert.equal(listing.publishedAt, null);
});

test('decodes HTML entities and strips tags from descriptions', () => {
  const source = { name: 'Fixture source', baseUrl: 'https://example.com/jobs' };
  const listing = normalizeListing({ title: 'Intern', companyName: 'Example', applicationUrl: '/apply/3', description: '<p>Build &amp; ship <strong>UI</strong></p>' }, source);
  assert.equal(listing.description, 'Build & ship UI');
});
