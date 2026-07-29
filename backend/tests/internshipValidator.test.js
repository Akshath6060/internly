import test from 'node:test';
import assert from 'node:assert/strict';
import { validateListing } from '../scrapers/validators/internshipValidator.js';

test('a listing with title, company, and an application URL is valid', () => {
  assert.doesNotThrow(() => validateListing({ title: 'Intern', companyName: 'Acme', applicationUrl: 'https://acme.com/apply' }));
});

test('a listing with title, company, and only a source URL is still valid', () => {
  assert.doesNotThrow(() => validateListing({ title: 'Intern', companyName: 'Acme', sourceUrl: 'https://acme.com/jobs' }));
});

test('a listing missing both title and company is rejected', () => {
  assert.throws(() => validateListing({ applicationUrl: 'https://acme.com/apply' }), /missing title.*missing company name/);
});

test('a listing with no usable URL at all is rejected', () => {
  assert.throws(() => validateListing({ title: 'Intern', companyName: 'Acme' }), /application or source URL/);
});
