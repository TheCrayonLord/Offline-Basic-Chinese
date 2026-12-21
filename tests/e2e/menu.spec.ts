import { test, expect, type Page } from '@playwright/test';
import { WORDS } from '../../src/core/words';
import { newSave } from '../../src/core/progress';

const KEY = 'zh-games-v1';

async function seed(page: Page, save: object): Promise<void> {
  await page.goto('/language-practice/');
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(save)] as const);
  await page.reload();
}

async function readSave(page: Page): Promise<ReturnType<typeof newSave>> {
  return page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? 'null'), KEY);
}

test('menu shows three games, streak and word count', async ({ page }) => {
  await page.goto('/language-practice/');
  await expect(page.getByTestId('menu-screen')).toBeVisible();
  await expect(page.locator('[data-game]')).toHaveCount(3);
  await expect(page.getByTestId('streak')).toHaveText(/1/);
  await expect(page.getByTestId('word-count')).toHaveText(/0\s*\/\s*\d{3}/);
  await expect(page.getByTestId('word-count')).toHaveText(new RegExp(`/\\s*${WORDS.length}`));
});

test('word count counts met words', async ({ page }) => {
  const save = newSave();
  save.words = {
    nihao: { level: 3, seen: 1, lastSeen: 1, due: 1, taught: true },
    xiexie: { level: 1, seen: 1, lastSeen: 1, due: 1, taught: true },
  };
  await seed(page, save);
  await expect(page.getByTestId('word-count')).toHaveText(new RegExp(`2\\s*/\\s*${WORDS.length}`));
});

test('unregistered games show coming soon and are disabled; falling and stall are playable', async ({ page }) => {
  await page.goto('/language-practice/');
  const journey = page.locator('[data-game=journey]');
  await expect(journey).toBeDisabled();
  await expect(journey).toContainText('Coming soon');
  const falling = page.locator('[data-game=falling]');
  await expect(falling).toBeEnabled();
  await expect(falling).not.toContainText('Coming soon');
  await expect(falling).toContainText('Best 0');
  const stall = page.locator('[data-game=stall]');
  await expect(stall).toBeEnabled();
  await expect(stall).not.toContainText('Coming soon');
  await expect(stall).toContainText('Day 1');
});

test('settings persist across reload', async ({ page }) => {
  await page.goto('/language-practice/');
  await page.getByTestId('open-settings').click();
  await expect(page.getByTestId('sound-toggle')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('sound-toggle').click();
  await page.getByTestId('pinyin-always').click();
  await page.reload();
  await page.getByTestId('open-settings').click();
  await expect(page.getByTestId('sound-toggle')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('pinyin-always')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('pinyin-mistake')).toHaveAttribute('aria-pressed', 'false');
});

test('reset asks first and clears progress', async ({ page }) => {
  const save = newSave();
  save.coins = 9;
  save.words = { nihao: { level: 3, seen: 1, lastSeen: 1, due: 1, taught: true } };
  await seed(page, save);
  await page.getByTestId('open-settings').click();

  await page.getByTestId('reset').click();
  await expect(page.getByTestId('reset-confirm')).toBeVisible();
  await page.getByTestId('reset-cancel').click();
  await expect(page.getByTestId('reset-confirm')).toHaveCount(0);
  expect((await readSave(page)).coins).toBe(9);

  await page.getByTestId('reset').click();
  await page.getByTestId('reset-confirm').click();
  const after = await readSave(page);
  expect(after.coins).toBe(0);
  expect(after.words).toEqual({});
  await page.reload();
  await expect(page.getByTestId('word-count')).toHaveText(/^\D*0\s*\//);
});

test('words page lists only open words with a strength', async ({ page }) => {
  const early = WORDS.find(w => w.set === 7)!;
  const save = newSave();
  save.earlyWords = [early.id];
  save.words = { nihao: { level: 4, seen: 3, lastSeen: 1, due: 1, taught: true } };
  await seed(page, save);
  await page.getByTestId('open-words').click();
  const rows = page.locator('[data-word]');
  const open = WORDS.filter(w => save.openSets.includes(w.set) || w.id === early.id);
  await expect(rows).toHaveCount(open.length);
  expect(await rows.evaluateAll(els => els.every(e => /^[0-5]$/.test(e.getAttribute('data-level') ?? '')))).toBe(true);
  await expect(page.locator('[data-word=nihao]')).toHaveAttribute('data-level', '4');
  await expect(page.locator(`[data-word=${early.id}]`)).toBeVisible();
  const closed = WORDS.find(w => w.set === 8)!;
  await expect(page.locator(`[data-word=${closed.id}]`)).toHaveCount(0);
  await page.getByTestId('back-to-menu').click();
  await expect(page.getByTestId('menu-screen')).toBeVisible();
});

async function smallTargets(page: Page): Promise<string[]> {
  return page.locator('#app').evaluate(app =>
    Array.from(app.querySelectorAll('button, [role=button], a, input'))
      .map(b => ({ b, r: b.getBoundingClientRect() }))
      .filter(({ r }) => r.width < 48 || r.height < 48)
      .map(({ b, r }) => `${b.outerHTML.slice(0, 80)} ${r.width}x${r.height}`));
}

test('tap targets are at least 48px', async ({ page }) => {
  await page.goto('/language-practice/');
  expect(await smallTargets(page)).toEqual([]);
  await page.getByTestId('open-words').click();
  expect(await smallTargets(page)).toEqual([]);
  await page.getByTestId('back-to-menu').click();
  await page.getByTestId('open-settings').click();
  expect(await smallTargets(page)).toEqual([]);
  await page.getByTestId('reset').click();
  expect(await smallTargets(page)).toEqual([]);
});

test('no emoji on any shell screen', async ({ page }) => {
  const emoji = /\p{Extended_Pictographic}/u;
  await page.goto('/language-practice/');
  expect(await page.locator('#app').innerText()).not.toMatch(emoji);
  await page.getByTestId('open-words').click();
  expect(await page.locator('#app').innerText()).not.toMatch(emoji);
  await page.getByTestId('back-to-menu').click();
  await page.getByTestId('open-settings').click();
  expect(await page.locator('#app').innerText()).not.toMatch(emoji);
  await page.getByTestId('reset').click();
  expect(await page.locator('#app').innerText()).not.toMatch(emoji);
});
