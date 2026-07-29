import test from 'node:test';
import assert from 'node:assert/strict';
import { describeSourceEligibility, serializeJob } from '../controllers/adminScraperController.js';
import { requireAdmin, requireStudent } from '../middleware/auth.js';

function fakeRes() {
  const res = { statusCode: 200, body: undefined };
  res.status = code => { res.statusCode = code; return res; };
  res.json = payload => { res.body = payload; return res; };
  return res;
}

test('admin authorization: a student is rejected from admin-only routes', () => {
  const res = fakeRes();
  let nextCalled = false;
  requireAdmin({ user: { role: 'student' } }, res, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.success, false);
});

test('admin authorization: admin and super_admin roles are allowed through', () => {
  for (const role of ['admin', 'super_admin']) {
    const res = fakeRes();
    let nextCalled = false;
    requireAdmin({ user: { role } }, res, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
  }
});

test('student-only middleware rejects admins', () => {
  const res = fakeRes();
  let nextCalled = false;
  requireStudent({ user: { role: 'admin' } }, res, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);
});

test('a missing source is rejected with 404', () => {
  assert.deepEqual(describeSourceEligibility(null), { ok: false, status: 404, code: 'NOT_FOUND', message: 'Scrape source not found.' });
});

test('a disabled source cannot be run', () => {
  const result = describeSourceEligibility({ isEnabled: false, robotsTxtAllowed: true, termsReviewed: true });
  assert.equal(result.ok, false);
  assert.equal(result.status, 409);
  assert.equal(result.code, 'SOURCE_DISABLED');
});

test('a source pending robots.txt/terms review cannot be run even if enabled', () => {
  const result = describeSourceEligibility({ isEnabled: true, robotsTxtAllowed: false, termsReviewed: true });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'SOURCE_NOT_APPROVED');
});

test('an enabled, approved source is runnable', () => {
  assert.deepEqual(describeSourceEligibility({ isEnabled: true, robotsTxtAllowed: true, termsReviewed: true }), { ok: true });
});

test('the live progress endpoint serializes every field the frontend polls for', () => {
  const job = {
    _id: 'job-1', sourceId: 'source-1', status: 'running', currentMessage: 'Processing page 4',
    pagesVisited: 4, itemsFound: 52, itemsInserted: 31, itemsUpdated: 8, duplicatesFound: 9, itemsFlagged: 4,
    startedAt: new Date('2026-07-29T15:30:00.000Z'), completedAt: null, errorMessage: null
  };
  assert.deepEqual(serializeJob(job), {
    jobId: 'job-1', sourceId: 'source-1', status: 'running', currentMessage: 'Processing page 4',
    pagesVisited: 4, itemsFound: 52, itemsInserted: 31, itemsUpdated: 8, duplicatesFound: 9, itemsFlagged: 4,
    startedAt: job.startedAt, completedAt: null, errorMessage: null
  });
});
