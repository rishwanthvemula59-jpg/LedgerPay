import { test, expect } from '@playwright/test';

const ROUTES = [
  { name: 'home', path: '/app' },
  { name: 'transactions', path: '/app/transactions' },
  { name: 'orders', path: '/app/orders' },
  { name: 'payment-links', path: '/app/payment-links' },
  { name: 'refunds', path: '/app/refunds' },
  { name: 'customers', path: '/app/customers' },
  { name: 'wallets', path: '/app/wallets' },
  { name: 'ledger', path: '/app/ledger' },
  { name: 'settlements', path: '/app/settlements' },
  { name: 'payouts', path: '/app/payouts' },
  { name: 'reconciliation', path: '/app/reconciliation' },
  { name: 'risk', path: '/app/risk' },
  { name: 'risk-queue', path: '/app/risk/queue' },
  { name: 'risk-rules', path: '/app/risk/rules' },
  { name: 'reports', path: '/app/reports' },
  { name: 'audit-logs', path: '/app/audit-logs' },
  { name: 'api-keys', path: '/app/developers/keys' },
  { name: 'webhooks', path: '/app/developers/webhooks' },
  { name: 'sandbox-lab', path: '/app/developers/sandbox' },
  { name: 'api-docs', path: '/app/developers/docs' },
];

test.describe('LedgerPay UI Acceptance & Responsive Visual Audit', () => {
  test('public landing page and authenticated workspaces render cleanly on desktop and mobile', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    // 1. Desktop Landing Page
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByText('Financial infrastructure built for trust.')).toBeVisible();
    await page.screenshot({ path: 'test-results/01-landing-desktop.png', fullPage: true });

    // 2. Sign In via Email & Password Form
    await page.goto('/signin');
    await page.getByLabel('Work email').fill('owner@kaverimerchant.in');
    await page.getByLabel('Password', { exact: true }).fill('LedgerPay#2026');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL('**/app');
    await expect(page.getByText('Total Payment Volume')).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(400);

    // 3. Visit all major routes on Desktop (1440x900)
    for (const r of ROUTES) {
      await page.goto(r.path);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(250);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
      expect(overflow, `Desktop horizontal overflow on ${r.path}`).toBe(false);
      await page.screenshot({ path: `test-results/desktop-${r.name}.png` });
    }

    // 4. Test Interactive Sandbox Simulation (Duplicate Payment Idempotency)
    await page.goto('/app/developers/sandbox');
    await page.getByRole('button', { name: /Duplicate Payment Request/i }).click();
    await page.getByRole('button', { name: /Run Live Simulation/i }).click();
    await expect(page.getByText(/Final Financial Outcome/i)).toBeVisible({ timeout: 15000 });
    await page.screenshot({ path: 'test-results/desktop-sandbox-result.png' });

    // 5. Test Global Cmd+K Search
    await page.keyboard.press('Control+k');
    await expect(page.getByPlaceholder(/Search payments, orders/i)).toBeVisible();
    await page.keyboard.press('Escape');

    // 6. Mobile Viewport (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/app');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(300);
    const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    expect(mobileOverflow, 'Mobile horizontal overflow on /app').toBe(false);
    await page.screenshot({ path: 'test-results/mobile-home.png' });

    await page.goto('/app/transactions');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'test-results/mobile-transactions.png' });

    expect(errors).toEqual([]);
  });
});
