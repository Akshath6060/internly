import test from 'node:test';
import assert from 'node:assert/strict';
import { preserveRoadmapProgress } from '../services/roadmapService.js';

test('roadmap refresh preserves progress for skills that remain in the gap', () => {
  const refreshed = preserveRoadmapProgress([
    { skill: 'react', order: 1 },
    { skill: 'node.js', order: 2 }
  ], {
    steps: [
      { skill: 'react', completionStatus: 'completed' },
      { skill: 'sql', completionStatus: 'in_progress' }
    ]
  });

  assert.deepEqual(refreshed.steps.map(step => [step.skill, step.completionStatus]), [
    ['react', 'completed'],
    ['node.js', 'not_started']
  ]);
  assert.equal(refreshed.progressPercentage, 50);
  assert.equal(refreshed.status, 'active');
});

test('a refreshed roadmap with no remaining gaps is completed', () => {
  const refreshed = preserveRoadmapProgress([], {
    steps: [{ skill: 'react', completionStatus: 'completed' }]
  });

  assert.deepEqual(refreshed.steps, []);
  assert.equal(refreshed.progressPercentage, 100);
  assert.equal(refreshed.status, 'completed');
});
