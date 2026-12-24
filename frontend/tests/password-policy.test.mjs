import test from 'node:test';
import assert from 'node:assert/strict';
import { hasValidNewPasswordLength, passwordCodePointLength } from '../src/lib/passwordPolicy.ts';

test('new password policy counts Unicode code points without trimming', () => {
  assert.equal(passwordCodePointLength('😀'.repeat(15)), 15);
  assert.equal(hasValidNewPasswordLength('😀'.repeat(14)), false);
  assert.equal(hasValidNewPasswordLength('😀'.repeat(15)), true);
  assert.equal(hasValidNewPasswordLength('😀'.repeat(256)), true);
  assert.equal(hasValidNewPasswordLength('😀'.repeat(257)), false);
  assert.equal(hasValidNewPasswordLength(` ${'a'.repeat(14)}`), true);
});
