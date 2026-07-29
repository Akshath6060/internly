/**
 * Minimum bar for a scraped listing to be worth keeping: a title, a company
 * name, and at least one usable URL (application or source). Everything
 * else is optional and may be null/empty - we never invent values.
 */
export function validateListing(listing) {
  const errors = [];
  if (!listing.title) errors.push('missing title');
  if (!listing.companyName) errors.push('missing company name');
  if (!listing.applicationUrl && !listing.sourceUrl) errors.push('missing a valid application or source URL');
  if (errors.length) throw new Error(`Invalid listing: ${errors.join(', ')}`);
  return listing;
}
