export const PROFILE_COMPLETION_FIELDS = [
  ['headline', 'Career headline'],
  ['bio', 'About you'],
  ['location', 'Location'],
  ['skills', 'At least one confirmed skill'],
  ['education', 'Education'],
  ['projects', 'At least one project'],
  ['resumeId', 'Resume']
];

const hasValue = value => Array.isArray(value) ? value.length > 0 : Boolean(value);

export function getProfileCompletionCriteria(profile = {}) {
  return PROFILE_COMPLETION_FIELDS.map(([key, label]) => ({ key, label, complete: hasValue(profile[key]) }));
}

export function calculateProfileCompletion(profile = {}) {
  const criteria = getProfileCompletionCriteria(profile);
  return Math.round(criteria.filter(item => item.complete).length / criteria.length * 100);
}
