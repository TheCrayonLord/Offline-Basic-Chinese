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

const GAMES = ['falling', 'stall', 'journey'] as const;

async function openAllGames(page: import('@playwright/test').Page): Promise<void> {
  for (const g of GAMES) {
    await page.locator(`[data-game=${g}]`).click();
    await expect(page.getByTestId(`${g}-screen`)).toBeVisible();
    await page.getByTestId('back-to-menu').click();
    await expect(page.getByTestId('menu-screen')).toBeVisible();
  }
}

test('all three games start with the network off and make no requests', async ({ page, context, baseURL }) => {
  await page.goto('/language-practice/?test=1');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('menu-screen')).toBeVisible();
  const failed: string[] = [];
  const urls: string[] = [];
  page.on('requestfailed', r => failed.push(r.url()));
  page.on('request', r => urls.push(r.url()));
  await openAllGames(page);
  expect(failed).toEqual([]);
  expect(urls.filter(u => !u.startsWith(baseURL!))).toEqual([]);
});

test('an online session makes no request outside the app origin', async ({ page, baseURL }) => {
  const urls: string[] = [];
  page.on('request', r => urls.push(r.url()));
  await page.goto('/language-practice/?test=1');
  await expect(page.getByTestId('menu-screen')).toBeVisible();
  await openAllGames(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  expect(urls.length).toBeGreaterThan(0);
  expect(urls.filter(u => !u.startsWith(baseURL!))).toEqual([]);
});

test('progress survives closing and reopening', async ({ context }) => {
  const first = await context.newPage();
  await first.goto('/language-practice/?test=1');
  await first.locator('[data-game=falling]').click();
  await expect(first.getByTestId('falling-screen')).toBeVisible();
  await first.evaluate(() => (window as any).__falling.tapCorrect());
  await expect(first.getByTestId('score')).toHaveText('10');
  await first.close();
  const second = await context.newPage();
  await second.goto('/language-practice/');
  await expect(second.getByTestId('word-count')).toHaveText(/^\D*1\s*\//);
});

test('the service worker precache covers the manifest and icons', async ({ page, context }) => {
  await page.goto('/language-practice/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // let the worker take control of the page
  await context.setOffline(true);
  const results = await page.evaluate(async () =>
    Promise.all(['manifest.webmanifest', 'icons/icon-180.png'].map(async p => (await fetch(p)).ok)));
  expect(results).toEqual([true, true]);
});
