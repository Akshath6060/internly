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
 * Looks for an existing internship matching the same listing using, in
 * order: source+externalId, canonical application URL, content hash,
 * normalised company+title, then description similarity as a last resort
 * among same-company candidates.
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
    const sameCompanyAndTitle = await Internship.findOne({
      companyName: new RegExp(`^${escapeRegex(listing.companyName)}$`, 'i'),
      title: new RegExp(`^${escapeRegex(listing.title)}$`, 'i')
    });
    if (sameCompanyAndTitle) return sameCompanyAndTitle;
  }

  if (listing.companyName && listing.description) {
    const sameCompanyCandidates = await Internship.find({
      companyName: new RegExp(`^${escapeRegex(listing.companyName)}$`, 'i')
    }).limit(25);
    const similar = sameCompanyCandidates.find(candidate => descriptionSimilarity(candidate.description, listing.description) >= 0.85);
    if (similar) return similar;
  }

  return null;
}
