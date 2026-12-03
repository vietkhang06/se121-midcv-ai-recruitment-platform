import { test, expect } from '@playwright/test';

test.describe('Figma Pixel-Perfect Authentication Screens & UX Verification', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test.beforeEach(async ({ page }) => {
    // Reset to Vietnamese default for predictable test baseline
    await page.addInitScript(() => {
      localStorage.setItem('midcv_lang', 'vi');
      localStorage.setItem('matchjd_theme', 'dark');
    });
  });

  test('01: Login uses the shared modal, password toggle and language switch', async ({ page }) => {
    await page.goto('/login?role=candidate');
    const dialog=page.getByTestId('auth-modal');
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('auth-hero-banner')).toHaveCount(0);
    const password=dialog.locator('#auth-login-password');
    await expect(password).toHaveAttribute('type','password');
    await password.locator('xpath=following-sibling::button').click();
    await expect(password).toHaveAttribute('type','text');
    await expect(dialog.getByRole('button',{name:'Google',exact:true})).toBeVisible();
    await expect(dialog.getByRole('button',{name:'GitHub',exact:true})).toBeVisible();
    await dialog.locator('button[title]').filter({hasText:'VI'}).click();
    await expect(dialog.getByRole('button',{name:'Sign in now',exact:true})).toBeVisible();
    await expect(dialog.locator('#auth-login-email')).toBeVisible();
  });

  test('02: HR login route uses the shared modal', async ({ page }) => {
    await page.goto('/employers/login');
    await expect(page.getByTestId('auth-modal')).toBeVisible();
    await expect(page.getByTestId('auth-hero-banner')).toHaveCount(0);
    await expect(page.locator('#auth-login-submit')).toBeVisible();
  });

  test('03: Candidate Register - Password Visibility Toggle, Password Strength Bar & Password Match Indicator', async ({ page }) => {
    await page.goto('/register?role=candidate');
    await page.waitForLoadState('domcontentloaded');

    // 1. Verify Left Column (Candidate Hero in VI)
    const hero = page.locator('[data-testid="auth-hero-banner"]');
    await expect(hero).toBeVisible();
    await expect(hero.getByRole('heading', { name: /bắt đầu hành trình/i })).toBeVisible();

    // 2. Verify Right Column (in VI)
    await expect(page.getByText('Đã có tài khoản?').first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tạo tài khoản ứng viên' })).toBeVisible();
    await expect(page.getByText('Bắt đầu hành trình tìm kiếm công việc thông minh cùng midCV.')).toBeVisible();

    // Verify Language Switcher & Dark/Light Theme Switch are present
    await expect(page.locator('#register-lang-switch-btn')).toBeVisible();
    await expect(page.getByRole('switch')).toBeVisible();

    // Verify Role Switcher
    await expect(page.locator('#register-role-candidate-btn')).toBeVisible();
    await expect(page.locator('#register-role-recruiter-btn')).toBeVisible();

    // Verify Email or Phone input
    const emailInput = page.locator('#register-email-input');
    await expect(emailInput).toBeVisible();

    // Verify Password Inputs
    const passwordInput = page.locator('#register-password-input');
    const confirmPasswordInput = page.locator('#register-confirm-password-input');
    await expect(passwordInput).toBeVisible();
    await expect(confirmPasswordInput).toBeVisible();
    await expect(passwordInput).toHaveAttribute('type', 'password');
    await expect(confirmPasswordInput).toHaveAttribute('type', 'password');

    // 3. Test Password Visibility Toggles for BOTH Password and Confirm Password
    const passwordToggleBtn = passwordInput.locator('xpath=following-sibling::button');
    const confirmPasswordToggleBtn = confirmPasswordInput.locator('xpath=following-sibling::button');

    await expect(passwordToggleBtn).toHaveAttribute('type', 'button');
    await expect(confirmPasswordToggleBtn).toHaveAttribute('type', 'button');

    // Toggle Password Visibility
    await passwordToggleBtn.click();
    await expect(passwordInput).toHaveAttribute('type', 'text');
    await passwordToggleBtn.click();
    await expect(passwordInput).toHaveAttribute('type', 'password');

    // Toggle Confirm Password Visibility
    await confirmPasswordToggleBtn.click();
    await expect(confirmPasswordInput).toHaveAttribute('type', 'text');
    await confirmPasswordToggleBtn.click();
    await expect(confirmPasswordInput).toHaveAttribute('type', 'password');

    // 4. Test Password Strength Bar UX
    await passwordInput.fill('weak');
    const strengthContainer = page.locator('[data-testid="password-strength-container"]');
    await expect(strengthContainer).toBeVisible();
    await expect(page.locator('[data-testid="password-strength-label"]')).toHaveText(/yếu/i);

    // Type strong password
    await passwordInput.fill('MidCV@2026Secure!');
    await expect(page.locator('[data-testid="password-strength-label"]')).toHaveText(/mạnh/i);

    // 5. Test Password Match Visual Notification
    // First, mismatched password
    await confirmPasswordInput.fill('MismatchPass');
    await expect(page.getByText('Mật khẩu chưa khớp')).toBeVisible();

    // Then, matching password
    await confirmPasswordInput.fill('MidCV@2026Secure!');
    await expect(page.getByText('Mật khẩu trùng khớp')).toBeVisible();

    // 6. Verify Terms & Privacy Agreement Checkbox
    await expect(page.getByText('Tôi đồng ý với')).toBeVisible();
    await expect(page.getByText('Điều khoản dịch vụ')).toBeVisible();
    await expect(page.getByText('Chính sách bảo mật')).toBeVisible();

    // 7. Verify Submit CTA in VI
    await expect(page.locator('#register-submit-btn')).toHaveText(/tạo tài khoản & nhận link xác thực/i);

    // 8. Verify Social Logins (Google, GitHub, LinkedIn)
    await expect(page.getByText('- Hoặc tiếp tục với -')).toBeVisible();
    await expect(page.getByRole('button', { name: /google/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /github/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /linkedin/i })).toBeVisible();

    // 9. Test Full Page English Translation on Register
    await page.locator('#register-lang-switch-btn').click();
    await expect(page.locator('#register-lang-switch-btn')).toHaveText(/EN/i);

    // Verify entire left hero translated to English
    await expect(hero.getByRole('heading', { name: /start your career/i })).toBeVisible();

    // Verify entire right form translated to English
    await expect(page.getByText('Already have an account?').first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Create Candidate Account' })).toBeVisible();
    await expect(page.locator('#register-role-candidate-btn')).toHaveText(/candidate/i);
    await expect(page.locator('#register-role-recruiter-btn')).toHaveText(/recruiter/i);
    await expect(page.getByText('Email or Phone number')).toBeVisible();
    await expect(page.getByText('Password *', { exact: true })).toBeVisible();
    await expect(page.getByText('Confirm Password *')).toBeVisible();
    await expect(page.getByText('Passwords match')).toBeVisible();
    await expect(page.locator('#register-submit-btn')).toHaveText(/create account & get verification link/i);

    // Take screenshot
    await page.screenshot({ path: 'e2e/screenshots/figma/03-candidate-register.png', fullPage: true });
  });

  test('04: HR Register - matches Recruiter Split Screen and Role Sync', async ({ page }) => {
    await page.goto('/register?role=hr');
    await page.waitForLoadState('domcontentloaded');

    // 1. Verify Left Column (HR Hero)
    const hero = page.locator('[data-testid="auth-hero-banner"]');
    await expect(hero).toBeVisible();
    await expect(hero.getByRole('heading', { name: /kết nối đúng ứng viên/i })).toBeVisible();
    await expect(hero.getByText(/tạo tài khoản nhà tuyển dụng trên midcv/i)).toBeVisible();

    // 2. Verify Right Column
    await expect(page.getByRole('heading', { name: 'Tạo tài khoản nhà tuyển dụng' })).toBeVisible();
    await expect(page.getByText('Tạo tài khoản tuyển dụng và bắt đầu kết nối với những ứng viên phù hợp.')).toBeVisible();

    // Verify Credentials & Security Inputs
    await expect(page.locator('#register-email-input')).toBeVisible();
    await expect(page.locator('#register-password-input')).toBeVisible();
    await expect(page.locator('#register-confirm-password-input')).toBeVisible();

    // Verify Social Logins
    await expect(page.getByRole('button', { name: /google/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /github/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /linkedin/i })).toBeVisible();

    // Verify Bottom Login Link
    await expect(page.getByText('Đăng nhập tại đây')).toBeVisible();

    // Take screenshot
    await page.screenshot({ path: 'e2e/screenshots/figma/04-hr-register.png', fullPage: true });
  });

  test('05: Mobile viewport responsive test (375x667)', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/login?role=candidate');
    await page.waitForLoadState('domcontentloaded');

    // Ensure no horizontal scrollbar on mobile
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1);

    // Verify key elements visible and accessible
    await expect(page.locator('#auth-login-email')).toBeVisible();
    await expect(page.locator('#auth-login-submit')).toBeVisible();

    await page.screenshot({ path: 'e2e/screenshots/figma/05-mobile-login.png', fullPage: true });
  });

  test('06: Tablet viewport responsive test (768x1024)', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/register?role=candidate');
    await page.waitForLoadState('domcontentloaded');

    // Ensure no horizontal overflow
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1);

    await expect(page.locator('#register-submit-btn')).toBeVisible();
    await page.screenshot({ path: 'e2e/screenshots/figma/06-tablet-register.png', fullPage: true });
  });
});
