import test from 'node:test';
import assert from 'node:assert/strict';
import { isInternship, looksRemote, rejectionReason } from '../scrapers/utils/internshipClassifier.js';

test('real internship titles are detected', () => {
  const titles = [
    'Software Engineer, Intern',
    'UX Design Intern',
    'Software Engineer Intern (Winter 2027)',
    'PhD GenAI Research Scientist Intern',
    'Deployment Strategist, Internship',
    'Trainee - Recruitment Coordinator',
    'Apprentice Electrician',
    'Working Student, Data Platform',
    'Summer Analyst, Markets'
  ];
  for (const title of titles) assert.equal(isInternship({ title }), true, `expected internship: ${title}`);
});

// These are the titles a naive substring check gets wrong, and they are extremely
// common on real job boards - every one of these was returned by a live ATS during
// development and would otherwise have been stored as an internship.
test('senior roles containing "intern" as a substring are NOT internships', () => {
  const titles = [
    'Senior Director, Internal Audit',
    'Product Marketing Manager, International',
    'IT Internal Auditor',
    'Head of Internal Communications',
    'Lead Internal Events & Production Strategist',
    'Business Strategy Developer - International',
    'Staff Experience Designer, International',
    'Senior Software Engineer - Full Stack Internal Tooling',
    'Internet Infrastructure Engineer',
    'Director, International Operations'
  ];
  for (const title of titles) assert.equal(isInternship({ title }), false, `expected NOT an internship: ${title}`);
});

test('a genuine internship keeps its classification even when the title also says International', () => {
  assert.equal(isInternship({ title: 'Software Engineer Intern, International' }), true);
});

test('structured employment-type fields from the ATS are trusted', () => {
  assert.equal(isInternship({ title: 'Associate Product Analyst', employmentType: 'Intern' }), true);
  assert.equal(isInternship({ title: 'Associate Product Analyst', employmentType: 'Internship' }), true);
  assert.equal(isInternship({ title: 'Associate Product Analyst', employmentType: 'FullTime' }), false);
});

test('an ATS department named "Internships" classifies the posting', () => {
  assert.equal(isInternship({ title: 'Research Scientist', department: 'Internships' }), true);
  assert.equal(isInternship({ title: 'Research Scientist', department: 'Engineering' }), false);
});

test('remote detection reads structured flags and free text', () => {
  assert.equal(looksRemote({ isRemote: true }), true);
  assert.equal(looksRemote({ workplaceType: 'Remote' }), true);
  assert.equal(looksRemote({ location: 'Work from home, India' }), true);
  assert.equal(looksRemote({ location: 'Bengaluru, Karnataka, India' }), false);
});

test('internshipOnly filters out non-internships with a stated reason', () => {
  assert.equal(rejectionReason({ title: 'Senior Director, Internal Audit' }, { internshipOnly: true }), 'not an internship');
  assert.equal(rejectionReason({ title: 'UX Design Intern' }, { internshipOnly: true }), null);
});

test('empty keyword and location lists mean "no filter", not "match nothing"', () => {
  const posting = { title: 'UX Design Intern', location: 'Bangalore, India' };
  assert.equal(rejectionReason(posting, { keywords: [], locations: [], internshipOnly: true }), null);
});

test('location filtering keeps India roles and rejects others', () => {
  const query = { locations: ['India', 'Remote'], internshipOnly: true };
  assert.equal(rejectionReason({ title: 'UX Design Intern', location: 'Bangalore, India' }, query), null);
  assert.equal(rejectionReason({ title: 'SWE Intern', location: 'Paris, France' }, query), 'no configured location matched');
});

test('a remote role satisfies a location filter that includes Remote', () => {
  const query = { locations: ['India', 'Remote'], internshipOnly: true };
  assert.equal(rejectionReason({ title: 'SWE Intern', location: 'Canada', isRemote: true }, query), null);
});

test('remoteOnly rejects onsite roles', () => {
  const query = { remoteOnly: true, internshipOnly: true };
  assert.equal(rejectionReason({ title: 'SWE Intern', location: 'Bengaluru, India' }, query), 'not a remote role');
  assert.equal(rejectionReason({ title: 'SWE Intern', location: 'Anywhere', isRemote: true }, query), null);
});

test('keywords match against the title and department together', () => {
  const query = { keywords: ['machine learning'], internshipOnly: true };
  assert.equal(rejectionReason({ title: 'Intern, Machine Learning Platform' }, query), null);
  assert.equal(rejectionReason({ title: 'Marketing Intern' }, query), 'no configured keyword matched');
});

test('listings with no published pay survive a minimum-stipend filter', () => {
  // Most ATS boards publish no salary at all; discarding them would hide the
  // majority of real internships rather than filtering low-paying ones.
  const query = { minimumStipend: 20000, internshipOnly: true };
  assert.equal(rejectionReason({ title: 'SWE Intern' }, query), null);
  assert.equal(rejectionReason({ title: 'SWE Intern', stipend: { maximum: 5000 } }, query), 'below the configured minimum stipend');
  assert.equal(rejectionReason({ title: 'SWE Intern', stipend: { maximum: 50000 } }, query), null);
});
