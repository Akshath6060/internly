import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isMoreCanonical, mergeExternalReferences, mergeSourceAttribution,
  pickCanonicalApplicationUrl, rankOf
} from '../scrapers/utils/sourceAttribution.js';
import { locationsOverlap, normalizeTitle, titleSimilarity } from '../services/internshipDeduplicationService.js';

test('the employer careers page outranks the ATS, which outranks portals and aggregators', () => {
  assert.ok(rankOf('company_careers') < rankOf('greenhouse'));
  assert.ok(rankOf('greenhouse') < rankOf('internshala'));
  assert.ok(rankOf('internshala') < rankOf('linkedin_api'));
  assert.equal(isMoreCanonical('company_careers', 'greenhouse'), true);
  assert.equal(isMoreCanonical('indeed_api', 'company_careers'), false);
});

test('two different sources resolving to the same URL are both preserved', () => {
  // Regression: de-duplicating this array by URL collapsed a company careers page
  // and the ATS behind it into one entry, erasing the cross-source attribution that
  // is the whole point of storing it.
  const url = 'https://stripe.com/jobs/search?gh_jid=8031833';
  let sources = mergeSourceAttribution([], { name: 'Stripe Careers', type: 'greenhouse', url });
  sources = mergeSourceAttribution(sources, { name: 'Stripe Careers Page (employer)', type: 'company_careers', url });

  assert.equal(sources.length, 2);
  // Sorted most-canonical first, and only the first is marked canonical.
  assert.equal(sources[0].type, 'company_careers');
  assert.equal(sources[0].isCanonical, true);
  assert.equal(sources[1].isCanonical, false);
});

test('seeing the same source again updates it instead of appending a duplicate', () => {
  const entry = { name: 'Stripe Careers', type: 'greenhouse', url: 'https://stripe.com/jobs/1' };
  let sources = mergeSourceAttribution([], entry);
  sources = mergeSourceAttribution(sources, entry);
  assert.equal(sources.length, 1);
});

test('external references de-duplicate by source and url', () => {
  let references = mergeExternalReferences([], [{ source: 'linkedin', url: 'https://www.linkedin.com/jobs/view/1' }]);
  references = mergeExternalReferences(references, [{ source: 'linkedin', url: 'https://www.linkedin.com/jobs/view/1' }]);
  references = mergeExternalReferences(references, [{ source: 'indeed', url: 'https://in.indeed.com/viewjob?jk=2' }]);
  assert.equal(references.length, 2);
  // Entries missing a source or url are discarded rather than stored half-formed.
  assert.equal(mergeExternalReferences([], [{ source: 'linkedin' }]).length, 0);
});

test('an employer-hosted apply URL is preferred over the ATS-hosted one', () => {
  assert.equal(
    pickCanonicalApplicationUrl({ employerUrl: 'https://stripe.com/jobs/1', atsUrl: 'https://boards.greenhouse.io/stripe/jobs/1' }),
    'https://stripe.com/jobs/1'
  );
  // When the "employer" URL is itself just the ATS, there is nothing better to pick.
  assert.equal(
    pickCanonicalApplicationUrl({ employerUrl: 'https://boards.greenhouse.io/x/jobs/1', atsUrl: 'https://boards.greenhouse.io/x/jobs/1' }),
    'https://boards.greenhouse.io/x/jobs/1'
  );
});

test('title normalisation collapses season and year decorations', () => {
  assert.equal(normalizeTitle('Software Engineer Intern (Summer 2027)'), normalizeTitle('Software Engineer Intern - Summer 2027'));
  assert.equal(normalizeTitle('Software Engineer, Intern'), 'software engineer intern');
});

test('a qualified role is not treated as the same title as its unqualified sibling', () => {
  // "Software Engineer, Internship - Defense Tech" and "Software Engineer, Internship"
  // are different Palantir openings; similarity must stay below the merge threshold.
  assert.ok(titleSimilarity('Software Engineer, Internship - Defense Tech', 'Software Engineer, Internship') < 0.75);
  // The same role written two ways across sources must stay above it.
  assert.ok(titleSimilarity('Software Engineer Intern', 'Software Engineer, Intern') >= 0.75);
});

test('locations overlap only when they plausibly describe the same place', () => {
  assert.equal(locationsOverlap('New York, NY', 'New York, NY'), true);
  assert.equal(locationsOverlap('SF; NYC; Seattle', 'NYC'), true);
  assert.equal(locationsOverlap('Bengaluru, Karnataka, India', 'London, United Kingdom'), false);
  // An unknown location on either side must not block a merge.
  assert.equal(locationsOverlap('', 'New York, NY'), true);
});
