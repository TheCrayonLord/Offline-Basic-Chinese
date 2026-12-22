import { test, expect, type Page } from '@playwright/test';

/** Requests that left the app's own origin (data: and blob: URLs never touch the network). */
const foreign = (urls: string[], baseURL: string): string[] => {
  const own = new URL(baseURL).origin;
  return urls.filter(u => /^https?:/i.test(u) && new URL(u).origin !== own);
};

/** Waits until the service worker controls the page, so offline loads really come from its cache. */
async function controlled(page: Page): Promise<void> {
  await page.evaluate(() => navigator.serviceWorker.ready);
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
}

test('loads, then reloads with the network off', async ({ page, context }) => {
  await page.goto('/Offline-Basic-Chinese/');
  await expect(page.locator('#app')).toContainText('学中文');
  await controlled(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#app')).toContainText('学中文');
});

test('manifest is installable', async ({ request }) => {
  const m = await (await request.get('/Offline-Basic-Chinese/manifest.webmanifest')).json();
  expect(m.display).toBe('standalone');
  expect(m.start_url).toBe('/Offline-Basic-Chinese/');
  expect(m.scope).toBe('/Offline-Basic-Chinese/');
});

const GAMES = ['falling', 'stall', 'journey', 'numbers'] as const;

async function openAllGames(page: import('@playwright/test').Page): Promise<void> {
  for (const g of GAMES) {
    await page.locator(`[data-game=${g}]`).click();
    await expect(page.getByTestId(`${g}-screen`)).toBeVisible();
    await page.getByTestId('back-to-menu').click();
    await expect(page.getByTestId('menu-screen')).toBeVisible();
  }
}

test('all four games start with the network off and make no requests', async ({ page, context, baseURL }) => {
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await controlled(page);
  const failed: string[] = [];
  const urls: string[] = [];
  page.on('requestfailed', r => failed.push(r.url()));
  page.on('request', r => urls.push(r.url()));
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('menu-screen')).toBeVisible();
  await openAllGames(page);
  expect(urls.length).toBeGreaterThan(0);   // the listeners saw the offline reload itself
  expect(failed).toEqual([]);
  expect(foreign(urls, baseURL!)).toEqual([]);
});

test('an online session makes no request outside the app origin', async ({ page, baseURL }) => {
  const urls: string[] = [];
  page.on('request', r => urls.push(r.url()));
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await expect(page.getByTestId('menu-screen')).toBeVisible();
  await openAllGames(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  expect(urls.length).toBeGreaterThan(0);
  expect(foreign(urls, baseURL!)).toEqual([]);
});

test('progress survives closing and reopening', async ({ context }) => {
  const first = await context.newPage();
  await first.goto('/Offline-Basic-Chinese/?test=1');
  await first.locator('[data-game=falling]').click();
  await expect(first.getByTestId('falling-screen')).toBeVisible();
  await first.evaluate(() => (window as any).__falling.tapCorrect());
  await expect(first.getByTestId('score')).toHaveText('10');
  await first.close();
  const second = await context.newPage();
  await second.goto('/Offline-Basic-Chinese/');
  await expect(second.getByTestId('word-count')).toHaveText(/^\D*1\s*\//);
});

test('the service worker precache covers the manifest and icons', async ({ page, context }) => {
  await page.goto('/Offline-Basic-Chinese/');
  await controlled(page);
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  const results = await page.evaluate(async () =>
    Promise.all(['manifest.webmanifest', 'icons/icon-180.png'].map(async p => (await fetch(p)).ok)));
  expect(results).toEqual([true, true]);
});
