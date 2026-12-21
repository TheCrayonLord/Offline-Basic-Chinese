import { test, expect } from '@playwright/test';

test('loads, then reloads with the network off', async ({ page, context }) => {
  await page.goto('/language-practice/');
  await expect(page.locator('#app')).toContainText('学中文');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#app')).toContainText('学中文');
});

test('manifest is installable', async ({ request }) => {
  const m = await (await request.get('/language-practice/manifest.webmanifest')).json();
  expect(m.display).toBe('standalone');
  expect(m.start_url).toBe('/language-practice/');
  expect(m.scope).toBe('/language-practice/');
});
