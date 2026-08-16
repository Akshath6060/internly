import mongoose from 'mongoose';
import { config } from '../config.js';
import { ScrapeJob, ScrapeSource } from '../models.js';
import { executeScrapeJob } from '../services/scraperService.js';

/**
 * Runs enabled scrape sources directly, in-process, and prints a per-source report.
 *
 * This is the operator/CI path. The admin console uses the BullMQ queue instead
 * (npm run worker), so that a run survives a page refresh or logout; this script
 * needs no Redis and is the quickest way to verify sources from a terminal.
 *
 *   node scripts/runScrapers.js              # every enabled, available source
 *   node scripts/runScrapers.js Stripe Hevo  # only sources whose name matches
 */
const symbols = { completed: '✓', partially_completed: '✓', failed: '✗', blocked: '⚠' };

async function main() {
  const filters = process.argv.slice(2);
  await mongoose.connect(config.mongoUri);

  const all = await ScrapeSource.find().sort({ name: 1 });
  const selected = all.filter(source => !filters.length
    || filters.some(filter => source.name.toLowerCase().includes(filter.toLowerCase())));

  if (!selected.length) {
    console.log('No scrape sources matched. Run "npm run seed:sources" first.');
    await mongoose.disconnect();
    return;
  }

  const totals = { inserted: 0, updated: 0, duplicates: 0, flagged: 0, ran: 0, blocked: 0, failed: 0 };

  for (const source of selected) {
    console.log(`\n${source.name}`);

    if (!source.isEnabled) {
      console.log(`  ${symbols.blocked} Disabled - skipped`);
      continue;
    }
    if (source.integrationStatus !== 'available') {
      // Reported, never silently skipped: the admin must see why a named source
      // produced no data rather than assume it ran and found nothing.
      console.log(`  ${symbols.blocked} ${source.integrationStatus}`);
      console.log(`  ${symbols.blocked} ${source.integrationMessage}`);
      totals.blocked += 1;
      continue;
    }

    const job = await ScrapeJob.create({ sourceId: source._id, status: 'queued' });
    try {
      const result = await executeScrapeJob(job._id);
      if (result.status === 'blocked') {
        console.log(`  ${symbols.blocked} Blocked: ${result.message}`);
        totals.blocked += 1;
        continue;
      }
      const counters = result.counters;
      const finished = await ScrapeJob.findById(job._id);
      console.log(`  ${symbols.completed} Connected`);
      console.log(`  ${symbols.completed} ${finished.itemsFound} internships detected`);
      console.log(`  ${symbols.completed} ${counters.itemsInserted} inserted`);
      console.log(`  ${symbols.completed} ${counters.duplicatesFound} duplicate`);
      if (counters.itemsFlagged) console.log(`  ${symbols.blocked} ${counters.itemsFlagged} flagged for manual review`);
      totals.inserted += counters.itemsInserted;
      totals.updated += counters.itemsUpdated;
      totals.duplicates += counters.duplicatesFound;
      totals.flagged += counters.itemsFlagged;
      totals.ran += 1;
    } catch (error) {
      console.log(`  ${symbols.failed} Failed: ${error.message}`);
      totals.failed += 1;
    }
  }

  console.log('\n--------------------------------------------------');
  console.log(`Sources run: ${totals.ran}   blocked: ${totals.blocked}   failed: ${totals.failed}`);
  console.log(`Inserted: ${totals.inserted}   updated: ${totals.updated}   duplicates merged: ${totals.duplicates}   flagged: ${totals.flagged}`);
  await mongoose.disconnect();
}

await main();
