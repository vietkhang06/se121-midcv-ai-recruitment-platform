import { expect, test } from '@playwright/test';

const base = 'http://localhost:8080/api/v1/auth/oauth';

for (const [provider, host] of [['google', 'accounts.google.com'], ['github', 'github.com']] as const) {
  test(`GK-AUTH-01 ${provider} configured provider start and cancellation`, async ({ request }) => {
    const start = await request.get(`${base}/${provider}/start?next=%2Fcandidate`, { maxRedirects: 0 });
    expect(start.status()).toBe(302);
    const authorization = new URL(start.headers()['location']);
    expect(authorization.hostname).toBe(host);
    const state = authorization.searchParams.get('state');
    expect(state).toBeTruthy();
    expect(authorization.searchParams.get('client_id')).toBeTruthy();
    const cancelled = await request.get(`${base}/${provider}/callback?state=${encodeURIComponent(state!)}&error=access_denied`, { maxRedirects: 0 });
    expect(cancelled.status()).toBe(302);
    const cancelledLocation = cancelled.headers()['location'];
    expect(cancelledLocation).toContain('oauth_error=cancelled');
    const replay = await request.get(`${base}/${provider}/callback?state=${encodeURIComponent(state!)}&error=access_denied`, { maxRedirects: 0 });
    expect(replay.status()).toBe(302);
    expect(replay.headers()['location']).toContain('oauth_error=invalid_state');
  });
}
