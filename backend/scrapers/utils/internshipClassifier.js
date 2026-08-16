/**
 * Decides whether a job posting is actually an internship, and whether it matches
 * the admin's configured search filters.
 *
 * The word-boundary anchoring here is not cosmetic. A naive `title.includes('intern')`
 * matches "Senior Director, Internal Audit" and "Product Manager, International" - two
 * of the most common titles on any large job board. Every `\b` below is load-bearing.
 */

const INTERNSHIP_TITLE_PATTERN = new RegExp(
  [
    String.raw`\b(intern|interns|internship|internships)\b`,
    String.raw`\b(trainee|trainees|traineeship)\b`,
    String.raw`\b(apprentice|apprentices|apprenticeship)\b`,
    String.raw`\bco-?op\b`,
    String.raw`\b(summer|winter|spring|fall)\s+(analyst|associate|scholar)\b`,
    String.raw`\b(graduate|campus|student)\s+(programme|program|scheme)\b`,
    String.raw`\bindustrial\s+placement\b`,
    String.raw`\bworking\s+student\b`
  ].join('|'),
  'i'
);

// Titles that contain an internship-looking word but are ordinary senior roles.
// These are checked against the *whole* title, after the pattern above matches.
const FALSE_POSITIVE_PATTERN = /\b(internal|international|internally|internationally|internet|alternate|alternative)\b/i;

const EMPLOYMENT_TYPE_PATTERN = /\b(intern|internship|trainee|apprentice|co-?op|working student)\b/i;

/**
 * True when the posting is an internship. `title` is the primary signal; an explicit
 * employment-type field from the ATS (Ashby's `employmentType`, Lever's
 * `categories.commitment`) is trusted on its own because it is structured data.
 */
export function isInternship({ title = '', employmentType = '', department = '' } = {}) {
  if (employmentType && EMPLOYMENT_TYPE_PATTERN.test(employmentType)) return true;

  const cleanTitle = String(title);
  if (INTERNSHIP_TITLE_PATTERN.test(cleanTitle)) {
    // "Software Engineer Intern, International" is still an internship - only reject
    // when stripping the false-positive words removes the internship signal entirely.
    const withoutFalsePositives = cleanTitle.replace(new RegExp(FALSE_POSITIVE_PATTERN.source, 'gi'), ' ');
    if (INTERNSHIP_TITLE_PATTERN.test(withoutFalsePositives)) return true;
  }

  // An ATS department literally called "Internships" is a reliable structured signal.
  return /^\s*internships?\s*$/i.test(String(department));
}

const REMOTE_PATTERN = /\b(remote|work\s?from\s?home|wfh|anywhere|distributed)\b/i;

export function looksRemote({ location = '', workplaceType = '', isRemote = false } = {}) {
  if (isRemote === true) return true;
  return REMOTE_PATTERN.test(String(workplaceType)) || REMOTE_PATTERN.test(String(location));
}

/** Case-insensitive substring match of any configured term against the given text. */
function matchesAnyTerm(terms, text) {
  if (!terms?.length) return true; // no filter configured on this axis
  const haystack = String(text || '').toLowerCase();
  return terms.some(term => {
    const needle = String(term || '').trim().toLowerCase();
    return needle.length > 0 && haystack.includes(needle);
  });
}

/**
 * Applies the admin's configured query to a raw posting. Returns a reason string when
 * the posting is filtered out, or null when it should be kept - the reason is logged
 * so the admin can see *why* a board returned fewer listings than it holds.
 */
export function rejectionReason(posting, query = {}) {
  const {
    keywords = [], locations = [], remoteOnly = false,
    minimumStipend = null, internshipOnly = true
  } = query;

  if (internshipOnly && !isInternship(posting)) return 'not an internship';

  // Keywords are matched against title + department + description so that an
  // "AI intern" filter still catches "Intern, Machine Learning Platform".
  const keywordHaystack = [posting.title, posting.department, posting.team, posting.description].filter(Boolean).join(' ');
  if (!matchesAnyTerm(keywords, keywordHaystack)) return 'no configured keyword matched';

  const remote = looksRemote(posting);
  if (remoteOnly && !remote) return 'not a remote role';

  if (locations.length) {
    // A remote role satisfies a location filter that itself includes "remote".
    const locationHaystack = [posting.location, posting.secondaryLocations, posting.country].filter(Boolean).join(' ');
    const locationMatched = matchesAnyTerm(locations, locationHaystack);
    const remoteAccepted = remote && locations.some(item => REMOTE_PATTERN.test(String(item)));
    if (!locationMatched && !remoteAccepted) return 'no configured location matched';
  }

  if (minimumStipend != null && minimumStipend > 0) {
    const maximum = posting.stipend?.maximum ?? posting.stipend?.minimum ?? null;
    // Unknown pay is kept, not discarded: most ATS boards publish no salary at all,
    // and dropping them would silently hide the majority of real internships.
    if (maximum != null && maximum > 0 && maximum < minimumStipend) return 'below the configured minimum stipend';
  }

  return null;
}
