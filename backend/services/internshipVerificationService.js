import dns from 'node:dns/promises';
import axios from 'axios';

const dangerousPhrases = ['registration fee', 'security deposit', 'processing fee', 'bank details', 'one time password', ' otp', 'pay to apply', 'card number', 'cvv', 'ifsc'];
const urgencyPhrases = ['urgent hiring immediately', 'act now', 'hurry up', 'limited seats', 'get rich quick', 'earn money fast'];
const shorteners = new Set(['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'cutt.ly', 'is.gd', 'ow.ly']);

/**
 * Applicant tracking systems employers legitimately host their application pages on.
 * A careers page redirecting to one of these is normal, not evasive: most companies
 * never host the application form on their own domain at all.
 */
const APPLICANT_TRACKING_HOSTS = [
  'greenhouse.io', 'lever.co', 'ashbyhq.com', 'smartrecruiters.com',
  'myworkdayjobs.com', 'workday.com', 'jobvite.com', 'icims.com',
  'taleo.net', 'successfactors.com', 'bamboohr.com', 'workable.com', 'recruitee.com'
];

export const isApplicantTrackingHost = hostname => {
  const host = String(hostname || '').toLowerCase().replace(/^www\./, '');
  return APPLICANT_TRACKING_HOSTS.some(ats => host === ats || host.endsWith(`.${ats}`));
};

/**
 * Source types retrieved from an employer's own official job-board API. Provenance is
 * a real legitimacy signal: these listings come from the company's own ATS over a
 * documented endpoint, not from an aggregator that anyone can post to.
 */
const OFFICIAL_SOURCE_TYPES = new Set(['company_careers', 'greenhouse', 'lever', 'ashby', 'smartrecruiters']);

const signal = (code, label, severity, scoreImpact, detail) => ({ code, label, severity, scoreImpact, detail });

/**
 * Runs heuristic legitimacy checks on a normalised listing and returns a
 * score, a status band, and the individual signals that produced it. This
 * is an automated aid to human review, never a guarantee of legitimacy.
 */
export async function verifyInternship(listing, { checkDns = true, checkRedirects = false, source = null } = {}) {
  const signals = [];
  let score = 65;

  // Provenance. A listing read from the employer's own ATS job-board API, through a
  // source whose robots.txt and terms were reviewed, starts from a stronger position
  // than an anonymous aggregator posting.
  const fromOfficialSource = Boolean(source && OFFICIAL_SOURCE_TYPES.has(source.sourceType)
    && source.robotsTxtAllowed && source.termsReviewed);
  let application;
  try { application = new URL(listing.applicationUrl); } catch { application = null; }

  if (!application) {
    score -= 40;
    signals.push(signal('invalid_url', 'Invalid application URL', 'danger', -40, 'The application URL cannot be parsed.'));
  } else {
    if (application.protocol === 'https:') { score += 8; signals.push(signal('https', 'Secure application URL', 'positive', 8, 'The application page uses HTTPS.')); }
    else { score -= 18; signals.push(signal('no_https', 'Application URL is not HTTPS', 'warning', -18, 'Sensitive information could be exposed in transit.')); }

    if (shorteners.has(application.hostname.replace(/^www\./, ''))) {
      score -= 25;
      signals.push(signal('shortener', 'URL shortener detected', 'danger', -25, 'The final application destination is obscured.'));
    }
    // "Is the application destination really this employer?" is one question, and
    // provenance, domain match and ATS hosting are three overlapping answers to it.
    // Award only the strongest that applies - stacking them saturates the score at
    // 100 for every official listing, which would leave it carrying no information.
    const domainMatches = Boolean(listing.companyDomain && application.hostname.endsWith(listing.companyDomain));
    const atsHosted = isApplicantTrackingHost(application.hostname);

    if (fromOfficialSource && domainMatches) {
      score += 20;
      signals.push(signal('official_source_domain_match', 'Official employer board, employer-hosted application', 'positive', 20,
        `Collected from ${source.name}'s official job-board API, applying on the company's own domain.`));
    } else if (fromOfficialSource) {
      score += 15;
      signals.push(signal('official_source', 'Retrieved from the employer\'s official job board', 'positive', 15,
        `Collected over the official public job-board API for ${source.name}.`));
    } else if (domainMatches) {
      score += 12;
      signals.push(signal('domain_match', 'Official domain match', 'positive', 12, 'The application host matches the stated company domain.'));
    } else if (atsHosted) {
      score += 8;
      signals.push(signal('ats_hosted', 'Application hosted on a known applicant tracking system', 'positive', 8,
        `${application.hostname} is a recognised ATS that employers use to host their own application pages.`));
    }

    if (checkRedirects) {
      try {
        const response = await axios.head(application.toString(), { maxRedirects: 5, timeout: 8000, validateStatus: () => true });
        const finalHost = new URL(response.request?.res?.responseUrl || application.toString()).hostname;
        // Landing on a recognised ATS is the normal path for a real employer, so it is
        // not treated as evasion the way an unrelated third-party host would be.
        const offDomain = finalHost !== application.hostname && listing.companyDomain && !finalHost.endsWith(listing.companyDomain);
        if (offDomain && !isApplicantTrackingHost(finalHost)) {
          score -= 15;
          signals.push(signal('suspicious_redirect', 'Application URL redirects off-domain', 'warning', -15, `Redirected to ${finalHost}, which does not match the stated company domain.`));
        }
      } catch { /* unreachable or blocked; not itself a scam signal */ }
    }
  }

  const text = `${listing.title || ''} ${listing.description || ''}`.toLowerCase();
  const feeSignals = dangerousPhrases.filter(term => text.includes(term));
  if (feeSignals.length) {
    const impact = Math.min(50, feeSignals.length * 20);
    score -= impact;
    signals.push(signal('sensitive_request', 'Suspicious request language', 'danger', -impact, `Detected: ${feeSignals.join(', ')}`));
  }
  const urgencySignals = urgencyPhrases.filter(term => text.includes(term));
  if (urgencySignals.length) {
    score -= 15;
    signals.push(signal('urgent_language', 'Scam-like urgent language', 'warning', -15, `Detected: ${urgencySignals.join(', ')}`));
  }

  // A missing employer name or description is a real gap. A missing deadline is not:
  // most job boards never publish one ("open until filled"), so scoring it as a
  // warning would push every legitimate ATS listing into the manual review queue.
  if (!listing.companyName || !listing.description) {
    score -= 15;
    signals.push(signal('missing_details', 'Important company or listing details are missing', 'warning', -15, 'Manual review should confirm the employer and the role description.'));
  } else if (!listing.applicationDeadline && !fromOfficialSource) {
    score -= 5;
    signals.push(signal('no_deadline', 'No application deadline published', 'warning', -5, 'The listing does not state a closing date; confirm the role is still open.'));
  }
  if (listing.applicationDeadline && new Date(listing.applicationDeadline) < new Date()) {
    score -= 30;
    signals.push(signal('expired_deadline', 'Application deadline has passed', 'danger', -30, 'The listing should be marked expired.'));
  }
  const maximum = listing.stipend?.maximum || listing.stipend?.minimum || 0;
  if (maximum > 1000000) {
    score -= 20;
    signals.push(signal('unrealistic_stipend', 'Unusually high stipend', 'warning', -20, 'The stated amount requires manual confirmation.'));
  }

  if (checkDns && listing.companyDomain) {
    try {
      await dns.resolve(listing.companyDomain);
      score += 5;
      signals.push(signal('dns_exists', 'Company domain resolves', 'positive', 5, 'DNS records were found for the stated domain.'));
    } catch {
      score -= 20;
      signals.push(signal('dns_missing', 'Company domain did not resolve', 'danger', -20, 'No DNS records were found at verification time.'));
    }
  }

  score = Math.max(0, Math.min(100, score));
  const verificationStatus = score >= 80 ? 'verified' : score >= 45 ? 'flagged' : 'rejected';
  const wording = score >= 80 ? 'Likely legitimate' : score >= 45 ? 'Requires manual review' : 'High-risk indicators detected';
  return {
    verificationScore: score,
    verificationStatus,
    verificationSignals: signals,
    verificationExplanation: `${wording}. This automated assessment is not proof of legitimacy.`,
    recommendedAdminAction: score >= 80 ? 'Publish with routine monitoring' : score >= 45 ? 'Review company and application destination' : 'Reject or hold listing and investigate high-risk signals'
  };
}
