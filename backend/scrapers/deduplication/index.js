import { Internship } from '../../models.js';

export async function findDuplicate(listing) {
  const exact = await Internship.findOne({
    $or: [
      ...(listing.externalId ? [{ sourceName: listing.sourceName, externalId: listing.externalId }] : []),
      { applicationUrl: listing.applicationUrl },
      { contentHash: listing.contentHash }
    ]
  });
  if (exact) return exact;
  return Internship.findOne({
    companyName: new RegExp(`^${listing.companyName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
    title: new RegExp(`^${listing.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
    location: listing.location
  });
}
