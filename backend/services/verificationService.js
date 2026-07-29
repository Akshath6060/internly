import dns from 'node:dns/promises';

const dangerousPhrases = ['registration fee', 'security deposit', 'processing fee', 'bank details', 'one time password', ' otp', 'pay to apply', 'urgent hiring immediately'];
const shorteners = new Set(['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'cutt.ly']);

const signal = (code, label, severity, scoreImpact, detail) => ({ code, label, severity, scoreImpact, detail });

export async function verifyInternship(listing, { checkDns = true } = {}) {
  const signals = [];
  let score = 65;
  let application;
  try { application = new URL(listing.applicationUrl); } catch { application = null; }

  if (!application) { score -= 40; signals.push(signal('invalid_url', 'Invalid application URL', 'danger', -40, 'The application URL cannot be parsed.')); }
  else {
    if (application.protocol === 'https:') { score += 8; signals.push(signal('https', 'Secure application URL', 'positive', 8, 'The application page uses HTTPS.')); }
    else { score -= 18; signals.push(signal('no_https', 'Application URL is not HTTPS', 'warning', -18, 'Sensitive information could be exposed in transit.')); }
    if (shorteners.has(application.hostname.replace(/^www\./, ''))) { score -= 25; signals.push(signal('shortener', 'URL shortener detected', 'danger', -25, 'The final application destination is obscured.')); }
    if (listing.companyDomain && application.hostname.endsWith(listing.companyDomain)) { score += 12; signals.push(signal('domain_match', 'Official domain match', 'positive', 12, 'The application host matches the stated company domain.')); }
  }

  const text = `${listing.title || ''} ${listing.description || ''}`.toLowerCase();
  const found = dangerousPhrases.filter(term => text.includes(term));
  if (found.length) { score -= Math.min(50, found.length * 20); signals.push(signal('sensitive_request', 'Suspicious request language', 'danger', -Math.min(50, found.length * 20), `Detected: ${found.join(', ')}`)); }
  if (!listing.companyName || !listing.description || !listing.applicationDeadline) { score -= 12; signals.push(signal('missing_details', 'Important company or listing details are missing', 'warning', -12, 'Manual review should confirm the employer and deadline.')); }
  if (listing.applicationDeadline && new Date(listing.applicationDeadline) < new Date()) { score -= 30; signals.push(signal('expired_deadline', 'Application deadline has passed', 'danger', -30, 'The listing should be marked expired.')); }
  const maximum = listing.stipend?.maximum || listing.stipend?.minimum || 0;
  if (maximum > 1000000) { score -= 20; signals.push(signal('unrealistic_stipend', 'Unusually high stipend', 'warning', -20, 'The stated amount requires manual confirmation.')); }

  if (checkDns && listing.companyDomain) {
    try { await dns.resolve(listing.companyDomain); score += 5; signals.push(signal('dns_exists', 'Company domain resolves', 'positive', 5, 'DNS records were found for the stated domain.')); }
    catch { score -= 20; signals.push(signal('dns_missing', 'Company domain did not resolve', 'danger', -20, 'No DNS records were found at verification time.')); }
  }

  score = Math.max(0, Math.min(100, score));
  const verificationStatus = score >= 80 ? 'verified' : score >= 50 ? 'flagged' : 'flagged';
  const wording = score >= 80 ? 'Likely legitimate' : score >= 50 ? 'Requires manual review' : 'High-risk indicators detected';
  return {
    verificationScore: score, verificationStatus, verificationSignals: signals,
    verificationExplanation: `${wording}. This automated assessment is not proof of legitimacy.`,
    recommendedAdminAction: score >= 80 ? 'Publish with routine monitoring' : score >= 50 ? 'Review company and application destination' : 'Hold listing and investigate high-risk signals'
  };
}
