import test from 'node:test';
import assert from 'node:assert/strict';
import { inferSkillsFromText } from '../services/matchService.js';

const taxonomy = [
  { canonicalName: 'javascript', displayName: 'JavaScript', aliases: ['js'] },
  { canonicalName: 'react', displayName: 'React', aliases: ['react.js', 'reactjs'] },
  { canonicalName: 'c++', displayName: 'C++', aliases: [] }
];

test('infers canonical internship skills from descriptions and aliases', () => {
  assert.deepEqual(
    inferSkillsFromText('Build user interfaces with ReactJS and modern JavaScript.', taxonomy),
    ['javascript', 'react']
  );
});

test('skill inference respects word boundaries', () => {
  assert.deepEqual(inferSkillsFromText('Coordinate projects and write documentation.', taxonomy), []);
  assert.deepEqual(inferSkillsFromText('Experience with C++ is required.', taxonomy), ['c++']);
});
