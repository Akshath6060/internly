import mongoose from 'mongoose';
import { config } from '../config.js';

/**
 * One-off migration that clears prototype data left over from before Internly
 * collected real listings, so the database holds only genuinely scraped records.
 *
 * Removes three things:
 *
 * 1. A stale unique index `id_1` on scrapesources. It comes from an older schema
 *    that had a numeric `id` field; the current schema has none, so every new
 *    source would insert `id: null` and collide with the previous one.
 *
 * 2. Hard-coded prototype internships. These are recognisable by the old field
 *    shape (`role`/`company` instead of `title`/`companyName`, plus UI-fixture
 *    fields like `initials`, `color` and `riskScore`) and by the absence of the
 *    `contentHash` every scraped listing carries.
 *
 * 3. Listings and sources pointing at the local /mock/ fixture board, which exists
 *    only as a self-owned scrape target for development.
 *
 * Safe to re-run: each step is a no-op once applied.
 */
const MOCK_URL_PATTERN = /\/mock\//;

export function isLegacyInternship(doc) {
  // Prototype rows predate the scraper entirely and have no content hash.
  const hasLegacyShape = doc.role !== undefined || doc.company !== undefined || doc.riskScore !== undefined;
  const missingScrapedFields = doc.title === undefined || doc.contentHash === undefined;
  const isMockFixture = MOCK_URL_PATTERN.test(doc.sourceUrl || '') || MOCK_URL_PATTERN.test(doc.applicationUrl || '');
  return hasLegacyShape || missingScrapedFields || isMockFixture;
}

export function isLegacySource(doc) {
  const hasLegacyShape = doc.baseUrl === undefined || doc.sourceType === undefined;
  const isMockFixture = MOCK_URL_PATTERN.test(doc.targetUrl || '') || MOCK_URL_PATTERN.test(doc.baseUrl || '');
  return hasLegacyShape || isMockFixture;
}

async function main() {
  await mongoose.connect(config.mongoUri);
  const db = mongoose.connection.db;

  const indexes = await db.collection('scrapesources').indexes();
  if (indexes.some(index => index.name === 'id_1')) {
    await db.collection('scrapesources').dropIndex('id_1');
    console.log('Dropped stale unique index scrapesources.id_1 (left over from a previous schema).');
  } else {
    console.log('No stale scrapesources.id_1 index present.');
  }

  const internships = await db.collection('internships').find({}).toArray();
  const legacyInternships = internships.filter(isLegacyInternship);
  if (legacyInternships.length) {
    await db.collection('internships').deleteMany({ _id: { $in: legacyInternships.map(doc => doc._id) } });
  }
  console.log(`Removed ${legacyInternships.length} mock/prototype internship record(s); ${internships.length - legacyInternships.length} real record(s) kept.`);

  const sources = await db.collection('scrapesources').find({}).toArray();
  const legacySources = sources.filter(isLegacySource);
  if (legacySources.length) {
    const ids = legacySources.map(doc => doc._id);
    await db.collection('scrapesources').deleteMany({ _id: { $in: ids } });
    // Their jobs and logs reference sources that no longer exist.
    await db.collection('scrapejobs').deleteMany({ sourceId: { $in: ids } });
  }
  console.log(`Removed ${legacySources.length} mock source configuration(s): ${legacySources.map(doc => doc.name).join(', ') || 'none'}`);

  // Job logs whose parent job is gone.
  const jobIds = (await db.collection('scrapejobs').find({}, { projection: { _id: 1 } }).toArray()).map(doc => doc._id);
  const orphanLogs = await db.collection('scrapejoblogs').deleteMany({ jobId: { $nin: jobIds } });
  console.log(`Removed ${orphanLogs.deletedCount} orphaned scrape job log(s).`);

  await mongoose.disconnect();
}

await main();
