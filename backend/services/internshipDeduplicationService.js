import { Internship } from '../models.js';

const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function tokenize(text) {
  return new Set(String(text || '').toLowerCase().match(/[a-z0-9]+/g) || []);
}

/** Jaccard similarity of two descriptions' word sets, 0..1. */
export function descriptionSimilarity(a, b) {
  const setA = tokenize(a), setB = tokenize(b);
  if (!setA.size || !setB.size) return 0;
  let intersection = 0;
  for (const token of setA) if (setB.has(token)) intersection += 1;
  return intersection / (setA.size + setB.size - intersection);
}

/**
 * Strips the decorations portals add to the same role - seasons, years, req IDs,
 * bracketed suffixes - so "Software Engineer Intern (Summer 2027)" and
 * "Software Engineer Intern - Summer 2027" collapse to the same key.
 */
export function normalizeTitle(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/\((?:[^()]*)\)|\[[^\]]*\]/g, ' ')
    .replace(/\b(summer|winter|spring|fall|autumn)\b/g, ' ')
    .replace(/\b20\d{2}\b/g, ' ')
    .replace(/\breq(?:uisition)?\s*#?\s*\w+/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Reduces a location to the tokens that decide whether two postings are the same
 * opening. Multi-city postings ("SF; NYC; Seattle") overlap when they share any city.
 */
export function locationTokens(location) {
  return new Set(
    String(location || '')
      .toLowerCase()
      .split(/[;,/|]|\bor\b|\band\b/)
      .map(part => part.replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
  );
}

/** True when two locations plausibly describe the same place (or either is unknown). */
export function locationsOverlap(a, b) {
  const setA = locationTokens(a), setB = locationTokens(b);
  // An unknown location on either side must not block a merge - many portals omit it.
  if (!setA.size || !setB.size) return true;
  for (const token of setA) {
    for (const other of setB) {
      if (token === other || token.includes(other) || other.includes(token)) return true;
    }
  }
  return false;
}

/** Jaccard similarity of two normalised titles' token sets, 0..1. */
export function titleSimilarity(a, b) {
  const setA = tokenize(normalizeTitle(a)), setB = tokenize(normalizeTitle(b));
  if (!setA.size || !setB.size) return 0;
  let intersection = 0;
  for (const token of setA) if (setB.has(token)) intersection += 1;
  return intersection / (setA.size + setB.size - intersection);
}

/**
 * True when the ATS itself has already told us these are two different openings:
 * same source, both carrying an external ID, and the IDs differ. That is
 * authoritative and must override every fuzzy heuristic below.
 */
function sourceSaysDistinct(candidate, listing) {
  return Boolean(
    listing.externalId && candidate.externalId
    && candidate.sourceName === listing.sourceName
    && candidate.externalId !== listing.externalId
  );
}

/**
 * Looks for an existing internship matching the same listing using, in order:
 * source+externalId, canonical application URL, content hash, then normalised
 * company+title+location, then description similarity among same-company candidates.
 *
 * The canonical-URL and content-hash rules are what merge the SAME opening collected
 * from DIFFERENT sources into one record.
 */
export async function findDuplicateInternship(listing) {
  const exact = await Internship.findOne({
    $or: [
      ...(listing.externalId ? [{ sourceName: listing.sourceName, externalId: listing.externalId }] : []),
      ...(listing.canonicalApplicationUrl ? [{ canonicalApplicationUrl: listing.canonicalApplicationUrl }] : []),
      { contentHash: listing.contentHash }
    ]
  });
  if (exact) return exact;

  if (listing.companyName && listing.title) {
    // Same company and same normalised title is not enough on its own: a company
    // routinely runs the same internship in several cities, and merging those would
    // hide every location but the first one from students.
    const sameCompany = (await Internship.find({
      companyName: new RegExp(`^${escapeRegex(listing.companyName)}$`, 'i')
    }).limit(200)).filter(candidate => !sourceSaysDistinct(candidate, listing));

    const targetTitle = normalizeTitle(listing.title);
    const sameRole = sameCompany.find(candidate =>
      normalizeTitle(candidate.title) === targetTitle && locationsOverlap(candidate.location, listing.location));
    if (sameRole) return sameRole;

    if (listing.description) {
      // Description similarity alone is unsafe: large employers reuse the same
      // "life at the company" boilerplate across every posting, so two genuinely
      // different roles in one city can exceed any description threshold. The title
      // must corroborate before the descriptions are allowed to merge two records.
      const similar = sameCompany.find(candidate =>
        titleSimilarity(candidate.title, listing.title) >= 0.75
        && locationsOverlap(candidate.location, listing.location)
        && descriptionSimilarity(candidate.description, listing.description) >= 0.92);
      if (similar) return similar;
    }
  }

  return null;
}
