import test from 'node:test';
import assert from 'node:assert/strict';
import { descriptionSimilarity } from '../services/internshipDeduplicationService.js';

test('identical descriptions are fully similar', () => {
  assert.equal(descriptionSimilarity('Build accessible interfaces with a product team.', 'Build accessible interfaces with a product team.'), 1);
});

test('unrelated descriptions score low similarity', () => {
  const similarity = descriptionSimilarity('Build accessible interfaces with a product team.', 'Analyse fraud transactions using machine learning models.');
  assert.ok(similarity < 0.2, `expected low similarity, got ${similarity}`);
});

test('near-duplicate descriptions with minor wording differences score highly', () => {
  const a = 'Join our core payments product team to design and build simple payments APIs and user flows.';
  const b = 'Join our core payments product team to design and build simple payment APIs and user flow.';
  assert.ok(descriptionSimilarity(a, b) >= 0.8, `expected high similarity, got ${descriptionSimilarity(a, b)}`);
});

test('descriptions identical apart from punctuation clear the 0.85 dedup threshold', () => {
  const a = 'Join our core payments product team to design and build simple payments APIs and user flows.';
  const b = 'Join our core payments product team to design and build simple payments APIs and user flows!';
  assert.ok(descriptionSimilarity(a, b) >= 0.85);
});

test('empty descriptions never match', () => {
  assert.equal(descriptionSimilarity('', 'Something'), 0);
  assert.equal(descriptionSimilarity('Something', ''), 0);
});
