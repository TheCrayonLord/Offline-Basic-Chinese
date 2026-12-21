import { test, expect, type Page } from '@playwright/test';

const KEY = 'zh-games-v1';

async function startFalling(page: Page): Promise<void> {
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await page.locator('[data-game=falling]').click();
  await expect(page.getByTestId('falling-screen')).toBeVisible();
}

test('play a run to game over and see the summary', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/?test=1'); await page.locator('[data-game=falling]').click();
  await page.evaluate(() => (window as any).__falling.tapCorrect());
  await expect(page.getByTestId('score')).toHaveText('10');
  for (let i = 0; i < 3; i++) { await page.evaluate(() => (window as any).__falling.tapWrong()); await page.waitForTimeout(1300); }
  await expect(page.getByTestId('summary')).toBeVisible();
  await page.getByTestId('summary-menu').click();
  await expect(page.locator('[data-game=falling]')).toContainText('10');
});

test('progress from a run is saved', async ({ page }) => {
  await startFalling(page);
  await page.evaluate(() => (window as any).__falling.tapCorrect());
  await expect(page.getByTestId('score')).toHaveText('10');
  await page.reload();
  await expect(page.getByTestId('word-count')).toHaveText(/^\D*1\s*\//);
  const save = await page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? 'null'), KEY);
  expect(Object.keys(save.words)).toHaveLength(1);
});

test('hiding the page pauses the run', async ({ page }) => {
  await startFalling(page);
  await expect(page.getByTestId('lives')).toHaveAttribute('data-lives', '3');
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByTestId('paused')).toBeVisible();
  const before = await page.evaluate(() => (window as any).__falling.state().drops.map((d: { y: number }) => d.y));
  await page.waitForTimeout(2000);
  const after = await page.evaluate(() => (window as any).__falling.state().drops.map((d: { y: number }) => d.y));
  expect(after).toEqual(before);
  await expect(page.getByTestId('lives')).toHaveAttribute('data-lives', '3');
  await expect(page.getByTestId('paused')).toContainText('Tap to continue');

  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByTestId('paused')).toBeVisible();
  await page.getByTestId('paused').click();
  await expect(page.getByTestId('paused')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as any).__falling.state().drops[0]?.y ?? 0)).toBeGreaterThan(before[0] ?? 0);
});

test('the test hook only exists with ?test=1', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/');
  await page.locator('[data-game=falling]').click();
  await expect(page.getByTestId('falling-screen')).toBeVisible();
  expect(await page.evaluate(() => '__falling' in window)).toBe(false);
});

test('tapping a falling tile on the canvas answers it', async ({ page }) => {
  await startFalling(page);
  const target = await page.evaluate(() => (window as any).__falling.correctPoint());
  const box = (await page.getByTestId('falling-canvas').boundingBox())!;
  await page.mouse.click(box.x + target.x, box.y + target.y);
  await expect(page.getByTestId('score')).toHaveText('10');
});

async function smallTargets(page: Page): Promise<string[]> {
  return page.locator('#app').evaluate(app =>
    Array.from(app.querySelectorAll('button, [role=button], a, input'))
      .map(b => ({ b, r: b.getBoundingClientRect() }))
      .filter(({ r }) => r.width < 48 || r.height < 48)
      .map(({ b, r }) => `${b.outerHTML.slice(0, 80)} ${r.width}x${r.height}`));
}

test('pause button, back button, tap targets and no emoji', async ({ page }) => {
  await startFalling(page);
  expect(await page.locator('#app').innerText()).not.toMatch(/\p{Extended_Pictographic}/u);
  expect(await smallTargets(page)).toEqual([]);
  await page.getByTestId('pause').click();
  await expect(page.getByTestId('paused')).toBeVisible();
  expect(await smallTargets(page)).toEqual([]);
  await page.getByTestId('paused').click();
  await page.getByTestId('back-to-menu').click();
  await expect(page.getByTestId('menu-screen')).toBeVisible();
});
