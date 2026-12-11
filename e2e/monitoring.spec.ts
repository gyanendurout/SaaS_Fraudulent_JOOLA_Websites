import { test, expect } from '@playwright/test';

test.describe('Brand monitoring — mentions', () => {
  test('is reachable from the main navigation', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Monitoring' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Brand monitoring' })).toBeVisible();
    await expect(page.getByRole('heading', { name: /^Mentions/ })).toBeVisible();
  });

  test('does not pull Google Alerts during a test run', async ({ page }) => {
    const pulls: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/monitoring/refresh')) pulls.push(request.url());
    });
    await page.goto('/monitoring');
    await expect(page.locator('#refresh-status')).toBeVisible();
    expect(pulls).toEqual([]);
  });

  test('keeps the chosen filters in the address and in the form', async ({ page }) => {
    await page.goto('/monitoring');
    await page.getByLabel('Risk', { exact: true }).selectOption('high');
    await page.getByLabel('Status', { exact: true }).selectOption('new');
    await page.getByRole('button', { name: 'Apply filters' }).click();

    await expect(page).toHaveURL(/risk=high/);
    await expect(page).toHaveURL(/status=new/);
    await expect(page.getByLabel('Risk', { exact: true })).toHaveValue('high');
    await expect(page.getByRole('link', { name: 'Export CSV' })).toHaveAttribute('href', /risk=high/);
  });

  test('ignores filter values it does not recognise', async ({ page }) => {
    const response = await page.goto('/monitoring?risk=extreme&status=deleted&page=-3&from=2026-02-31');
    expect(response?.status()).toBe(200);
    await expect(page.getByLabel('Risk', { exact: true })).toHaveValue('');
  });

  test('does not scroll sideways on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto('/monitoring');
    const overflows = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflows).toBe(false);
  });

  test('returns 404 for a mention id that is not valid', async ({ page }) => {
    const response = await page.goto('/monitoring/mention/not-a-real-id');
    expect(response?.status()).toBe(404);
  });
});

test.describe('Brand monitoring — keywords', () => {
  test('lists the starter keywords', async ({ page }) => {
    await page.goto('/monitoring/keywords');
    await expect(page.getByRole('cell', { name: 'JOOLA', exact: true })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'JO0LA', exact: true })).toBeVisible();
  });

  test('refuses a feed link that is not Google Alerts, and saves nothing', async ({ page }) => {
    await page.goto('/monitoring/keywords');
    await page.locator('#kw-term-new').fill('E2E probe keyword');
    await page.locator('#kw-rss-new').fill('https://evil.example/alerts/feeds/1/2');
    await page.getByRole('button', { name: 'Add keyword' }).click();

    await expect(page.locator('#kw-result-new')).toContainText(/google alerts/i);

    await page.reload();
    await expect(page.getByRole('cell', { name: 'E2E probe keyword' })).toHaveCount(0);
  });
});

test.describe('Brand monitoring — safe list', () => {
  test('shows the official JOOLA site', async ({ page }) => {
    await page.goto('/monitoring/safe-list');
    await expect(page.getByRole('cell', { name: 'joola.com', exact: true })).toBeVisible();
  });

  test('refuses to safe-list a whole marketplace, and saves nothing', async ({ page }) => {
    await page.goto('/monitoring/safe-list');
    await page.locator('#safe-domain').fill('amazon.com');
    await page.getByRole('button', { name: 'Add to safe list' }).click();

    await expect(page.locator('#safe-result')).toContainText(/marketplace or social platform/i);

    await page.reload();
    await expect(page.getByRole('cell', { name: 'amazon.com', exact: true })).toHaveCount(0);
  });
});

test.describe('Brand monitoring — endpoints', () => {
  test('exports the filtered list as CSV', async ({ request }) => {
    const response = await request.get('/monitoring/export?risk=high');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('text/csv');
    expect(response.headers()['content-disposition']).toMatch(/attachment; filename="joola-mentions-\d{4}-\d{2}-\d{2}\.csv"/);
    expect(await response.text()).toContain('URL,Domain,Date found,Published,Risk level,Risk score,Category,Reasons,Status,Notes');
  });

  test('the refresh endpoint cannot be triggered with GET', async ({ request }) => {
    const response = await request.get('/api/monitoring/refresh');
    expect(response.status()).toBe(405);
  });
});
