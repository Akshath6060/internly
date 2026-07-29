import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeListing, normalizeSkill, normalizeWorkMode, parseStipend, safeUrl } from '../scrapers/normalizers/listingNormalizer.js';

test('normalizes aliases and work modes', () => {
  assert.equal(normalizeSkill('ReactJS'), 'react');
  assert.equal(normalizeSkill('Mongo'), 'mongodb');
  assert.equal(normalizeWorkMode('Work from home'), 'remote');
});

test('normalizes stipends and rejects unsafe URLs', () => {
  assert.deepEqual(parseStipend('₹20k - ₹30k per month'), { minimum: 20000, maximum: 30000 });
  assert.equal(safeUrl('javascript:alert(1)', 'https://example.com'), null);
});

test('content hash is deterministic', () => {
  const source = { name: 'Fixture source', baseUrl: 'https://example.com/jobs' };
  const raw = { title: 'React Intern', companyName: 'Example', description: '<p>Build UI</p>', location: 'Remote', requiredSkills: ['JS'], applicationUrl: '/apply/1' };
  assert.equal(normalizeListing(raw, source).contentHash, normalizeListing(raw, source).contentHash);
});
