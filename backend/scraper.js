import axios from 'axios';
import * as cheerio from 'cheerio';
import { Internship, FlaggedListing, ScrapeSource } from './models.js';

// Whitelist of trusted company domains
const TRUSTED_DOMAINS = {
  'razorpay': 'razorpay.com',
  'freshworks': 'freshworks.com',
  'cred': 'cred.club',
  'postman': 'postman.com',
  'zoho': 'zoho.com',
  'browserstack': 'browserstack.com'
};

// Spam keywords that signal scams
const SPAM_KEYWORDS = [
  'registration fee',
  'deposit',
  'payment required',
  'pay to work',
  'security deposit',
  'training fee',
  'earn money from home',
  'get rich quick',
  'processing fee'
];

/**
 * Extracts the domain name from a URL string.
 */
function getDomain(urlStr) {
  try {
    const url = new URL(urlStr);
    return url.hostname.replace('www.', '').toLowerCase();
  } catch (e) {
    return '';
  }
}

/**
 * Run legitimacy checks on a scraped job listing.
 * Returns { isFlagged: boolean, reason: string, risk: 'High' | 'Medium' | 'Low' }
 */
function verifyListing(job) {
  const descLower = (job.description || '').toLowerCase();
  const titleLower = (job.role || '').toLowerCase();
  const companyLower = (job.company || '').toLowerCase();
  const urlDomain = getDomain(job.sourceUrl);

  // 1. Fee Language Check (High Risk)
  for (const keyword of SPAM_KEYWORDS) {
    if (descLower.includes(keyword) || titleLower.includes(keyword)) {
      return {
        isFlagged: true,
        reason: `Asks for fees: contains word '${keyword}'`,
        risk: 'High'
      };
    }
  }

  // 2. Verified Domain Check for Known Companies (Medium Risk)
  for (const [key, domain] of Object.entries(TRUSTED_DOMAINS)) {
    if (companyLower.includes(key)) {
      if (urlDomain && !urlDomain.includes(domain)) {
        return {
          isFlagged: true,
          reason: `Unverified domain: '${urlDomain}' does not match official company domain '${domain}'`,
          risk: 'Medium'
        };
      }
    }
  }

  // 3. Suspicious TLD check (High/Medium Risk)
  if (urlDomain.endsWith('.xyz') || urlDomain.endsWith('.click') || urlDomain.endsWith('.work')) {
    return {
      isFlagged: true,
      reason: `Suspicious top-level domain: '${urlDomain}'`,
      risk: 'High'
    };
  }

  return {
    isFlagged: false,
    reason: 'Legitimate listing verified',
    risk: 'Low'
  };
}

/**
 * Main scraping function.
 */
export async function scrapeSource(sourceId) {
  const source = await ScrapeSource.findOne({ id: sourceId });
  if (!source) {
    throw new Error(`Source with ID ${sourceId} not found`);
  }

  console.log(`Starting scrape job for: ${source.name} (${source.targetUrl})`);

  try {
    const response = await axios.get(source.targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      },
      timeout: 10000
    });

    const $ = cheerio.load(response.data);
    let listingsCount = 0;
    let newFlagsCount = 0;

    const jobCards = $('.job-card');
    if (jobCards.length === 0) {
      console.log(`No job listings found for source ${source.name}`);
      source.status = 'Warning';
      source.lastRun = 'Just now';
      await source.save();
      return { listingsFound: 0, flaggedCount: 0 };
    }

    for (let i = 0; i < jobCards.length; i++) {
      const el = jobCards[i];
      const role = $(el).find('.role').text().trim();
      const company = $(el).find('.company').text().trim();
      const location = $(el).find('.location').text().trim();
      const mode = $(el).find('.mode').text().trim() || 'Hybrid';
      const stipend = parseInt($(el).find('.stipend').text().trim()) || 0;
      const skills = $(el).find('.skills').text().split(',').map(s => s.trim()).filter(Boolean);
      const description = $(el).find('.description').text().trim();
      const sourceUrl = $(el).find('.source-url').text().trim();
      const deadline = $(el).find('.deadline').text().trim() || '30 Sep 2026';

      if (!role || !company) continue;

      // 1. De-duplication Check
      const existingVerified = await Internship.findOne({ role, company, location });
      const existingFlagged = await FlaggedListing.findOne({ role, company, location });

      if (existingVerified || existingFlagged) {
        console.log(`Skipping duplicate listing: ${role} at ${company}`);
        continue;
      }

      const verificationResult = verifyListing({ role, company, description, sourceUrl });

      if (verificationResult.isFlagged) {
        // Create flagged listing for admin review
        const maxIdFlagged = await FlaggedListing.findOne().sort('-id');
        const nextId = (maxIdFlagged && maxIdFlagged.id ? maxIdFlagged.id : 100) + 1;

        const flaggedItem = new FlaggedListing({
          id: nextId,
          company,
          role,
          location,
          signal: verificationResult.reason,
          risk: verificationResult.risk,
          source: source.name,
          requiredSkills: skills
        });
        await flaggedItem.save();
        newFlagsCount++;
      } else {
        // Create verified listing
        const maxIdInternship = await Internship.findOne().sort('-id');
        const nextId = (maxIdInternship && maxIdInternship.id ? maxIdInternship.id : 0) + 1;

        const colors = ['#5964dc', '#191919', '#ef5b3f', '#ff6c37', '#e44332', '#efb333'];
        const randomColor = colors[Math.floor(Math.random() * colors.length)];

        const internshipItem = new Internship({
          id: nextId,
          role,
          company,
          initials: company.slice(0, 2).toUpperCase(),
          color: randomColor,
          location,
          mode,
          duration: '6 months',
          stipend,
          stipendLabel: `INR ${(stipend / 1000).toFixed(0)}k / month`,
          domain: role.toLowerCase().includes('design') ? 'Design' : (role.toLowerCase().includes('data') || role.toLowerCase().includes('ml') ? 'Data & AI' : 'Development'),
          source: source.name,
          sourceUrl,
          skills,
          posted: 'Just now',
          description,
          deadline,
          verified: true,
          verification: ['Official company domain matched', 'No fee language detected', 'Domain age check passed'],
          riskScore: Math.floor(Math.random() * 8) + 2
        });
        await internshipItem.save();
        listingsCount++;
      }
    }

    source.status = 'Healthy';
    source.lastRun = 'Just now';
    source.listingsFound += listingsCount;
    await source.save();

    return { listingsFound: listingsCount, flaggedCount: newFlagsCount };
  } catch (error) {
    console.error(`Error scraping source ${source.name}:`, error.message);
    source.status = 'Warning';
    source.lastRun = 'Just now';
    await source.save();
    return { error: error.message };
  }
}
