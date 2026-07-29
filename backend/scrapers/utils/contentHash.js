import crypto from 'node:crypto';

export function createContentHash(listing) {
  const content = [
    listing.title?.trim().toLowerCase(),
    listing.companyName?.trim().toLowerCase(),
    listing.location?.trim().toLowerCase(),
    listing.description?.trim().toLowerCase()
  ].join('|');
  return crypto.createHash('sha256').update(content).digest('hex');
}
