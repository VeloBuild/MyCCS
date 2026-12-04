import { expect, test } from '@playwright/test';

declare const process: {
  env: {
    STAGING_WEB_ADMIN_URL?: string;
    REQUIRE_STAGING_SMOKE?: string;
  };
};

const stagingUrl = process.env.STAGING_WEB_ADMIN_URL?.trim().replace(/\/+$/, '') ?? '';
const requireStagingSmoke = process.env.REQUIRE_STAGING_SMOKE === '1';

test.describe('MyCCS Web Admin staging smoke', () => {
  if (requireStagingSmoke && !stagingUrl) {
    test('requires STAGING_WEB_ADMIN_URL when REQUIRE_STAGING_SMOKE=1', () => {
      throw new Error('STAGING_WEB_ADMIN_URL is required when REQUIRE_STAGING_SMOKE=1');
    });
    return;
  }

  test.skip(
    !stagingUrl,
    'Set STAGING_WEB_ADMIN_URL to run staging-backed web-admin smoke checks'
  );

  test('serves /login with HTTP 200 and Cloudflare Pages security headers', async ({ page }) => {
    const response = await page.goto(`${stagingUrl}/login`, { waitUntil: 'domcontentloaded' });
    expect(response).not.toBeNull();
    expect(response!.status()).toBe(200);

    const headers = response!.headers();
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['content-security-policy']).toContain("default-src 'self'");

    await expect(page.getByRole('heading', { name: 'MyCCS Web Admin' })).toBeVisible();
    await expect(page.getByLabel('Institutional Email')).toBeVisible();
  });

  test('redirects unauthenticated / to /login without exposing portal content or secret keys', async ({
    page,
  }) => {
    await page.goto(`${stagingUrl}/`, { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'MyCCS Web Admin' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign in to Web Admin' })).toBeVisible();
    await expect(page.getByText('GMetrix Certification Keys')).toHaveCount(0);

    const html = await page.content();
    expect(html).not.toContain('sb_secret_');
    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toContain('sb_secret_');
  });
});
