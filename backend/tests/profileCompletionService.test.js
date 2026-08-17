import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateProfileCompletion, getProfileCompletionCriteria } from '../services/profileCompletionService.js';

test('profile completion is based on seven explicit criteria and reaches 100%', () => {
  const profile = {
    headline: 'Frontend developer', bio: 'Student developer', location: 'Kozhikode',
    skills: [{ name: 'React' }], education: [{ institution: 'College' }],
    projects: [{ title: 'Internly' }], resumeId: 'resume-id'
  };
  assert.equal(calculateProfileCompletion(profile), 100);
  assert.equal(getProfileCompletionCriteria(profile).every(item => item.complete), true);
});

test('empty arrays do not count toward profile completion', () => {
  const profile = { education: [{}], skills: [], projects: [] };
  assert.equal(calculateProfileCompletion(profile), 14);
});
