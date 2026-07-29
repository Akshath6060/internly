import test from 'node:test';
import assert from 'node:assert/strict';
import { determineJobStatus } from '../services/scraperService.js';

test('a job that inserts or updates nothing is marked failed', () => {
  assert.equal(determineJobStatus({ itemsInserted: 0, itemsUpdated: 0, warnings: [] }), 'failed');
  assert.equal(determineJobStatus({ itemsInserted: 0, itemsUpdated: 0, warnings: [{ level: 'error', message: 'boom' }] }), 'failed');
});

test('a job that collects data with no errors is completed', () => {
  assert.equal(determineJobStatus({ itemsInserted: 5, itemsUpdated: 0, warnings: [] }), 'completed');
});

test('a job that collects some data but hit per-listing errors is partially_completed', () => {
  assert.equal(determineJobStatus({ itemsInserted: 3, itemsUpdated: 2, warnings: [{ level: 'warning', message: 'bad listing' }] }), 'partially_completed');
});
