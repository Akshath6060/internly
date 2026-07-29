import crypto from 'node:crypto';
import * as cheerio from 'cheerio';

const canonicalSkills = new Map([['js', 'javascript'], ['reactjs', 'react'], ['nodejs', 'node.js'], ['mongo', 'mongodb'], ['aws ec2', 'amazon ec2']]);
export const normalizeSkill = value => canonicalSkills.get(String(value).trim().toLowerCase()) || String(value).trim().toLowerCase();
export const normalizeWorkMode = value => /remote|work.?from.?home|wfh/i.test(value) ? 'remote' : /hybrid/i.test(value) ? 'hybrid' : 'onsite';
export const cleanText = value => cheerio.load(`<div>${value || ''}</div>`)('div').text().replace(/\s+/g, ' ').trim();

export function safeUrl(value, baseUrl) {
  try {
    const url = new URL(value, baseUrl);
    if (!['http:', 'https:'].includes(url.protocol) || ['javascript:', 'data:'].some(prefix => value?.startsWith(prefix))) return null;
    url.hash = '';
    return url.toString();
  } catch { return null; }
}

export function parseStipend(value) {
  const text = String(value || '').replace(/,/g, '');
  const numbers = [...text.matchAll(/\d+(?:\.\d+)?/g)].map(match => Number(match[0]) * (/k/i.test(text) ? 1000 : 1));
  return { minimum: numbers[0] || 0, maximum: numbers[1] || numbers[0] || 0 };
}

export function normalizeListing(raw, source) {
  const listing = {
    title: cleanText(raw.title), companyName: cleanText(raw.companyName),
    companyDomain: raw.companyDomain?.toLowerCase(), companyWebsite: safeUrl(raw.companyWebsite, source.baseUrl),
    description: cleanText(raw.description), responsibilities: raw.responsibilities || [],
    requiredSkills: [...new Set((raw.requiredSkills || []).map(normalizeSkill))],
    preferredSkills: [...new Set((raw.preferredSkills || []).map(normalizeSkill))],
    location: cleanText(raw.location) || 'Not specified', workMode: normalizeWorkMode(raw.workMode || raw.location),
    duration: cleanText(raw.duration), stipend: typeof raw.stipend === 'object' ? raw.stipend : parseStipend(raw.stipend),
    currency: raw.currency || 'INR', applicationDeadline: raw.applicationDeadline ? new Date(raw.applicationDeadline) : null,
    applicationUrl: safeUrl(raw.applicationUrl, source.baseUrl), sourceName: source.name,
    sourceUrl: safeUrl(raw.sourceUrl || source.baseUrl, source.baseUrl), externalId: raw.externalId,
    publishedAt: raw.publishedAt ? new Date(raw.publishedAt) : null, scrapedAt: new Date(), lastSeenAt: new Date()
  };
  const hashInput = [listing.title.toLowerCase(), listing.companyName.toLowerCase(), listing.location.toLowerCase(), listing.description.toLowerCase()].join('|');
  listing.contentHash = crypto.createHash('sha256').update(hashInput).digest('hex');
  return listing;
}
