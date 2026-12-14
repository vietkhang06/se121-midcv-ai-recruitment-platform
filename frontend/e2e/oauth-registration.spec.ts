import { test, expect } from '@playwright/test';

test.beforeEach(async ({page}) => {
  await page.addInitScript(() => { localStorage.setItem('midcv_lang','en'); });
});
for (const role of ['CANDIDATE','HR']) {
  test(`provider profile prefills registration for ${role}`,async ({page}) => {
    await page.route('**/api/v1/auth/oauth/registration-profile',route => route.fulfill({json:{success:true,data:{email:'verified@example.invalid',fullName:'Provider Name',emailVerified:true,provider:'google'}}}));
    let sent: Record<string,unknown> | undefined;
    await page.route('**/api/v1/auth/oauth/complete',async route => {
      sent=route.request().postDataJSON();
      await route.fulfill({json:{success:true,data:{email:'verified@example.invalid',status:'READY',ticket:'one-use-fixture'}}});
    });
    await page.route('**/oauth/callback?*', route => route.fulfill({contentType:'text/html',body:'<p>Login exchange fixture</p>'}));
    await page.goto(`/oauth/complete?ticket=browser-fixture&next=${role==='HR'?'%2Frecruiter':'%2Fcandidate'}`);
    await expect(page.getByLabel('Full name')).toHaveValue('Provider Name');
    await expect(page.getByLabel('Email',{exact:true})).toHaveValue('verified@example.invalid');
    await expect(page.getByLabel('Email',{exact:true})).toHaveAttribute('readonly','');
    await expect(page.getByLabel('Role',{exact:true})).toHaveValue(role);
    await expect(page.getByLabel('Role',{exact:true}).locator('option')).toHaveCount(2);
    if(role==='HR') await page.getByLabel('Company name',{exact:true}).fill('Demo Company');
    await page.getByRole('button',{name:'Complete registration',exact:true}).click();
    await expect(page).toHaveURL(/\/oauth\/callback\?/);
    expect(new URL(page.url()).searchParams.get('next')).toBe(role === 'HR' ? '/recruiter' : '/candidate');
    expect(sent?.role).toBe(role);
    expect(sent?.fullName).toBe('Provider Name');
  });
}

test('missing provider email can be supplied and role switched',async ({page}) => {
  await page.route('**/api/v1/auth/oauth/registration-profile',route => route.fulfill({json:{success:true,data:{email:'',fullName:'GitHub User',emailVerified:false,provider:'github'}}}));
  await page.route('**/api/v1/auth/oauth/complete', route => route.fulfill({json:{success:true,data:{email:'owner@example.invalid',status:'EMAIL_VERIFICATION_REQUIRED'}}}));
  await page.goto('/oauth/complete?ticket=browser-fixture');
  await expect(page.getByLabel('Full name')).toHaveValue('GitHub User');
  await page.getByLabel('Email',{exact:true}).fill('owner@example.invalid');
  await page.getByLabel('Role',{exact:true}).selectOption('HR');
  await expect(page.getByLabel('Company name',{exact:true})).toBeVisible();
  await expect(page.getByText('This email will require MidCV email verification.')).toBeVisible();
  await page.getByLabel('Company name',{exact:true}).fill('Demo Company');
  await page.getByRole('button',{name:'Complete registration',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'Verify'})).toBeVisible();
});

for(const path of ['/employers/login','/employers/register']) {
  test(`HR can start Google OAuth from ${path}`,async ({page}) => {
    let next='';
    await page.route('**/api/v1/auth/oauth/google/start?*',async route => {
      next=new URL(route.request().url()).searchParams.get('next') || '';
      await route.fulfill({contentType:'text/html',body:'<p>Provider navigation fixture</p>'});
    });
    await page.goto(path);
    // The dev server can render these pages before React finishes hydrating them.
    await expect(async () => {
      await page.getByRole('button', {name:'Show password', exact:true}).first().click();
      await expect(page.getByRole('button', {name:'Hide password', exact:true}).first()).toBeVisible();
    }).toPass({timeout:15000});
    await page.getByRole('button',{name:'Google',exact:true}).click();
    await expect.poll(()=>next).toBe('/recruiter');
  });
}

test('existing HR can link Google from profile while unconfigured GitHub stays disabled', async ({page, baseURL}) => {
  if (!baseURL) throw new Error('Cần địa chỉ Frontend thử cho fixture liên kết OAuth.');
  const authorizationUrl = new URL('/oauth-link-fixture', baseURL).href;
  const token = `fixture.${Buffer.from(JSON.stringify({exp:4102444800})).toString('base64url')}.fixture`;
  await page.addInitScript(token => {
    localStorage.setItem('auth_token', token);
    localStorage.setItem('auth_user', JSON.stringify({id:'hr-fixture',role:'RECRUITER',email:'hr@example.invalid',fullName:'Old Name',emailVerified:true}));
    localStorage.setItem('hasSeenFirstVisitOnboarding','true');
  }, token);
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = [];
    if (path.endsWith('/recruiter/profile')) data = {fullName:'Stored HR Name',email:'hr@example.invalid',company:{name:'Existing Company',verificationStatus:'VERIFIED'}};
    if (path.endsWith('/oauth/connections')) data = {google:{configured:true,connected:false},github:{configured:false,connected:false},linkedin:{configured:false,connected:false}};
    if (path.endsWith('/oauth/google/link')) data = {authorizationUrl};
    await route.fulfill({json:{success:true,data}});
  });
  await page.route('**/oauth-link-fixture',route => route.fulfill({contentType:'text/html',body:'Linked navigation fixture'}));
  await page.goto('/recruiter/profile');
  const connections = page.getByRole('heading',{name:'Sign-in connections'}).locator('..');
  await expect(connections.getByRole('button',{name:'Connect',exact:true}).nth(1)).toBeDisabled();
  await connections.getByRole('button',{name:'Connect',exact:true}).first().click();
  await expect(page).toHaveURL(authorizationUrl);
  const user = await page.evaluate(() => JSON.parse(localStorage.getItem('auth_user') || '{}'));
  expect(user.role).toBe('RECRUITER');
});
