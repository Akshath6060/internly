import test from 'node:test';
import assert from 'node:assert/strict';
import { passwordPattern, hashPassword, verifyPassword } from '../services/authService.js';

test('password policy rejects weak passwords', () => {
  assert.equal(passwordPattern.test('password'), false);
  assert.equal(passwordPattern.test('Password1!'), true);
});

test('bcrypt hashes and verifies without storing plaintext', async () => {
  const password = 'StrongPassword1!';
  const hash = await hashPassword(password);
  assert.notEqual(hash, password);
  assert.equal(await verifyPassword(password, hash), true);
  assert.equal(await verifyPassword('WrongPassword1!', hash), false);
});
