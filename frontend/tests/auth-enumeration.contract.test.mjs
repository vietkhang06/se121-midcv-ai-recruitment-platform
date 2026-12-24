import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('registration validates email format locally and never preflights account existence', async () => {
  const source = await readFile(new URL('../src/components/auth/AuthModal.tsx', import.meta.url), 'utf8');
  assert.match(source, /id="auth-register-email" type="email"/);
  assert.doesNotMatch(source, /checkEmailAvailability|EmailCheckStatus|ALREADY_EXISTS|Email có thể sử dụng|Email đã tồn tại/);
  assert.match(source, /name@example\.com/);
  assert.match(source, /Nếu địa chỉ email đủ điều kiện đăng ký, midCV sẽ gửi hướng dẫn xác thực tài khoản\./);
});
