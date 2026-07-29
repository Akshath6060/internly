import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { StaticHtmlScraper, parseHtmlListings, findNextHtmlPageUrl } from '../scrapers/adapters/StaticHtmlScraper.js';

const fixtureSource = {
  baseUrl: 'https://fixture.invalid/jobs',
  selectors: new Map(Object.entries({
    card: '.job-card', title: '.role', company: '.company', location: '.location',
    workMode: '.mode', duration: '.duration', stipend: '.stipend',
    description: '.description', skills: '.skills', applicationUrl: '.source-url', deadline: '.deadline'
  }))
};

test('static adapter parses stored HTML fixtures without live network access', async () => {
  const html = await fs.readFile(new URL('./fixtures/public_board.html', import.meta.url), 'utf8');
  const listings = new StaticHtmlScraper(fixtureSource, 'fixture-job-id').parseListings(html);
  assert.equal(listings.length, 5);
  assert.equal(listings[0].title, 'Software Engineer Intern');
  assert.deepEqual(listings[0].requiredSkills, ['React', 'JavaScript', 'CSS', 'Git']);
  assert.match(listings[2].description, /registration fee/i);
});

test('parseHtmlListings throws a clear error when the listing container selector is missing', () => {
  assert.throws(() => parseHtmlListings('<div></div>', { selectors: new Map() }), /listingContainer/);
});

test('next-page URL is resolved for next_button pagination and built for page_param pagination', () => {
  const html = '<a class="next" href="/jobs?page=2">Next</a>';
  const nextButtonSource = { ...fixtureSource, pagination: { type: 'next_button' }, selectors: new Map([...fixtureSource.selectors, ['nextPage', 'a.next']]) };
  assert.equal(findNextHtmlPageUrl(html, nextButtonSource, 'https://fixture.invalid/jobs', 1), 'https://fixture.invalid/jobs?page=2');

  const pageParamSource = { ...fixtureSource, listingUrl: 'https://fixture.invalid/jobs', pagination: { type: 'page_param', pageParam: 'page' } };
  assert.equal(findNextHtmlPageUrl(html, pageParamSource, 'https://fixture.invalid/jobs', 1), 'https://fixture.invalid/jobs?page=2');

  const noneSource = { ...fixtureSource, pagination: { type: 'none' } };
  assert.equal(findNextHtmlPageUrl(html, noneSource, 'https://fixture.invalid/jobs', 1), null);
});
