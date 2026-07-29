import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { StaticHtmlScraper } from '../scrapers/sourceAdapters/staticHtml.js';

test('static adapter parses stored HTML fixtures without live network access', async () => {
  const html = await fs.readFile(new URL('./fixtures/public_board.html', import.meta.url), 'utf8');
  const source = {
    baseUrl: 'https://fixture.invalid/jobs',
    selectors: new Map(Object.entries({
      card: '.job-card', title: '.role', company: '.company', location: '.location',
      workMode: '.mode', duration: '.duration', stipend: '.stipend',
      description: '.description', skills: '.skills', applicationUrl: '.source-url', deadline: '.deadline'
    }))
  };
  const listings = new StaticHtmlScraper(source, { logs: [] }).parseListings(html);
  assert.equal(listings.length, 5);
  assert.equal(listings[0].title, 'Software Engineer Intern');
  assert.deepEqual(listings[0].requiredSkills, ['React', ' JavaScript', ' CSS', ' Git']);
  assert.match(listings[2].description, /registration fee/i);
});
