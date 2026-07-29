import test from 'node:test';
import assert from 'node:assert/strict';
import { matchSkillsFromCatalog } from '../routes/student.js';

test('resume extraction works without a seeded database taxonomy', () => {
  const text = `
    SKILLS
    Python · Django · Flask
    JavaScript · TypeScript · React.js · Tailwind CSS
    PROJECTS
    Built a TensorFlow.js application using Vite and Git.
  `;
  const skills = matchSkillsFromCatalog(text);
  const names = skills.map(skill => skill.name);
  for (const expected of ['Python', 'Django', 'Flask', 'JavaScript', 'TypeScript', 'React', 'Tailwind CSS', 'TensorFlow.js', 'Vite', 'Git']) {
    assert.ok(names.includes(expected), `Expected ${expected} to be extracted`);
  }
});
