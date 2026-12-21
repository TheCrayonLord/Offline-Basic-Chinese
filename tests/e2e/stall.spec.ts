import { test, expect, type Page } from '@playwright/test';
import { newSave } from '../../src/core/progress';

const KEY = 'zh-games-v1';
type Save = ReturnType<typeof newSave>;

async function seed(page: Page, save: Save): Promise<void> {
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(save)] as const);
  await page.reload();
}

const readSave = (page: Page): Promise<Save> => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? 'null'), KEY);
const hook = <T>(page: Page, fn: string): Promise<T> => page.evaluate(f => (window as any).__stall[f](), fn);

async function openStall(page: Page): Promise<void> {
  await page.locator('[data-game=stall]').click();
  await expect(page.getByTestId('stall-screen')).toBeVisible();
}

async function startDay(page: Page, force?: string): Promise<void> {
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await openStall(page);
  if (force) await page.evaluate(k => (window as any).__stall.force(k), force);
  await page.getByTestId('start-day').click();
}

/** Puts exactly the current order on the tray. */
async function fillTray(page: Page): Promise<void> {
  const order = await hook<{ lines: { wordId: string; qty: number }[] }>(page, 'order');
  for (const l of order.lines) for (let i = 0; i < l.qty; i++) await page.locator(`[data-menu="${l.wordId}"]`).click();
}

/** Puts one item on the tray that is not the order (the tray keeps it after a miss). */
async function fillWrong(page: Page): Promise<void> {
  const order = await hook<{ lines: { wordId: string; qty: number }[] }>(page, 'order');
  const ids = await page.locator('[data-menu]').evaluateAll(els => els.map(e => e.getAttribute('data-menu')!));
  const only = order.lines.length === 1 && order.lines[0].qty === 1 ? order.lines[0].wordId : null;
  await page.locator(`[data-menu="${ids.find(id => id !== only)}"]`).click();
}

/** Serves a wrong tray twice so the customer leaves. */
async function loseCustomer(page: Page): Promise<void> {
  const before = await hook<{ lost: number }>(page, 'state');
  await expect.poll(async () => (await hook<{ phase: string }>(page, 'state')).phase).toBe('order');
  await fillWrong(page);
  await page.getByTestId('serve').click();
  await expect.poll(async () => (await hook<{ attempt: number; lockMs: number }>(page, 'state')).lockMs).toBe(0);
  await page.getByTestId('serve').click();
  await expect.poll(async () => (await hook<{ lost: number }>(page, 'state')).lost).toBe(before.lost + 1);
}

async function finishDayByLosing(page: Page): Promise<void> {
  for (let i = 0; i < 3; i++) await loseCustomer(page);
  await expect(page.getByTestId('summary')).toBeVisible();
}

test('serve a correct order and get paid', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/?test=1'); await page.locator('[data-game=stall]').click(); await page.getByTestId('start-day').click();
  const order = await page.evaluate(() => (window as any).__stall.order());
  for (const l of order.lines) for (let i = 0; i < l.qty; i++) await page.locator(`[data-menu="${l.wordId}"]`).click();
  await page.getByTestId('serve').click();
  await expect(page.getByTestId('coins')).not.toHaveText('0');
});

test('placed items show on the tray and tapping one takes it off', async ({ page }) => {
  await startDay(page);
  const order = await hook<{ lines: { wordId: string }[] }>(page, 'order');
  const id = order.lines[0].wordId;
  await page.locator(`[data-menu="${id}"]`).click();
  await page.locator(`[data-menu="${id}"]`).click();
  await expect(page.locator(`[data-tray="${id}"]`)).toContainText('2');
  await page.locator(`[data-tray="${id}"]`).click();
  await expect(page.locator(`[data-tray="${id}"]`)).toContainText('1');
  await page.locator(`[data-tray="${id}"]`).click();
  await expect(page.locator(`[data-tray="${id}"]`)).toHaveCount(0);
});

test('a wrong tray shows pinyin and allows one more try', async ({ page }) => {
  await startDay(page);
  await expect(page.getByTestId('order-pinyin')).toHaveCount(0);
  const order = await hook<{ text: string; pinyin: string }>(page, 'order');
  await fillWrong(page);
  await page.getByTestId('serve').click();
  await expect(page.getByTestId('order-pinyin')).toHaveText(order.pinyin);
  const s = await hook<{ attempt: number; order: { text: string }; lost: number }>(page, 'state');
  expect(s.attempt).toBe(2);
  expect(s.order.text).toBe(order.text);
  expect(s.lost).toBe(0);
  await expect(page.getByTestId('lives')).toHaveAttribute('data-lives', '3');
  await expect.poll(async () => (await hook<{ lockMs: number }>(page, 'state')).lockMs).toBe(0);
  while (await page.locator('[data-tray]').count()) await page.locator('[data-tray]').first().click();
  await fillTray(page);
  await page.getByTestId('serve').click();
  await expect.poll(async () => (await hook<{ served: number }>(page, 'state')).served).toBe(1);
  await expect(page.getByTestId('coins')).not.toHaveText('0');
});

test('a lost customer costs a heart', async ({ page }) => {
  await startDay(page);
  await loseCustomer(page);
  await expect(page.getByTestId('lives')).toHaveAttribute('data-lives', '2');
});

test('pinyin always and never follow the setting', async ({ page }) => {
  const save = newSave();
  save.settings.pinyin = 'always';
  await seed(page, save);
  await openStall(page);
  await page.getByTestId('start-day').click();
  await expect(page.getByTestId('order-pinyin')).toBeVisible();

  save.settings.pinyin = 'never';
  await seed(page, save);
  await openStall(page);
  await page.getByTestId('start-day').click();
  await fillWrong(page);
  await page.getByTestId('serve').click();
  await expect.poll(async () => (await hook<{ attempt: number }>(page, 'state')).attempt).toBe(2);
  await expect(page.getByTestId('order-pinyin')).toHaveCount(0);
});

test('finishing a day opens the shop and the day number goes up after reload', async ({ page }) => {
  await startDay(page);
  await expect(page.getByTestId('day')).toHaveText('1');
  await finishDayByLosing(page);
  await page.getByTestId('summary-again').click();
  await expect(page.getByTestId('shop-screen')).toBeVisible();
  await page.getByTestId('shop-done').click();
  await expect(page.getByTestId('menu-screen')).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-game=stall]')).toContainText('Day 2');
  await openStall(page);
  await expect(page.getByTestId('day')).toHaveText('2');
  expect((await readSave(page)).stall.day).toBe(2);
});

test('buying a menu item makes it appear on the next day', async ({ page }) => {
  const save = newSave();
  save.coins = 200;
  await seed(page, save);
  await openStall(page);
  await page.getByTestId('start-day').click();
  await finishDayByLosing(page);
  await page.getByTestId('summary-again').click();
  const item = page.locator('[data-shop^="word:"]').first();
  const id = (await item.getAttribute('data-shop'))!.slice('word:'.length);
  await expect(page.locator(`[data-menu="${id}"]`)).toHaveCount(0);
  await item.click();
  expect((await readSave(page)).stall.menu).toContain(id);
  expect((await readSave(page)).coins).toBeLessThan(200);
  await page.getByTestId('shop-done').click();
  await openStall(page);
  await page.getByTestId('start-day').click();
  await expect(page.locator(`[data-menu="${id}"]`)).toBeVisible();
  await expect(page.locator(`[data-menu="${id}"]`)).toHaveClass(/is-new/);
  const order = await hook<{ lines: { wordId: string; qty: number }[] }>(page, 'order');
  expect(order.lines).toEqual([{ wordId: id, qty: 1 }]);
  const after = await readSave(page);
  expect(after.words[id]?.taught).toBe(true);
  expect(after.stall.toIntroduce ?? []).not.toContain(id);
});

test('quitting early keeps introductions that were not presented yet', async ({ page }) => {
  const save = newSave();
  const [a, b] = save.stall.menu.slice(2);
  save.stall.toIntroduce = [a, b];
  await seed(page, save);
  await openStall(page);
  await page.getByTestId('start-day').click();
  expect((await hook<{ lines: { wordId: string }[] }>(page, 'order')).lines[0].wordId).toBe(a);
  await page.getByTestId('back-to-menu').click();
  const after = await readSave(page);
  expect(after.stall.toIntroduce).toEqual([b]);
  expect(after.words[a]?.taught).toBe(true);
});

test('a paying customer needs the right change', async ({ page }) => {
  await startDay(page, 'paying');
  const order = await hook<{ kind: string; total: number; paid: number }>(page, 'order');
  expect(order.kind).toBe('paying');
  await fillTray(page);
  await page.getByTestId('serve').click();
  await expect(page.locator('[data-change]')).toHaveCount(4);
  await expect(page.getByTestId('paid')).toContainText(String(order.paid));
  await expect(page.locator('[data-menu]')).toHaveCount(0);
  await page.locator(`[data-change="${order.paid - order.total}"]`).click();
  await expect.poll(async () => (await hook<{ served: number }>(page, 'state')).served).toBe(1);
  expect((await readSave(page)).coins).toBeGreaterThanOrEqual(order.total);
});

test('serve is disabled while the tray is empty', async ({ page }) => {
  await startDay(page, 'plain');
  await expect(page.getByTestId('serve')).toBeDisabled();
  await fillTray(page);
  await expect(page.getByTestId('serve')).toBeEnabled();
  expect((await hook<{ attempt: number }>(page, 'state')).attempt).toBe(1);
});

test('a customer who is missed twice and leaves records the miss once', async ({ page }) => {
  await startDay(page, 'plain');
  const order = await hook<{ lines: { wordId: string }[] }>(page, 'order');
  await loseCustomer(page);
  const after = await readSave(page);
  for (const l of order.lines) expect(after.words[l.wordId]).toMatchObject({ seen: 1, level: 0 });
});

test('wrong change is recorded against the money words, not the food', async ({ page }) => {
  await startDay(page, 'paying');
  const order = await hook<{ lines: { wordId: string }[]; total: number; paid: number }>(page, 'order');
  await fillTray(page);
  await page.getByTestId('serve').click();
  const due = order.paid - order.total;
  const wrongAmount = await page.locator('[data-change]').evaluateAll(
    (els, d) => els.map(e => Number(e.getAttribute('data-change'))).find(n => n !== d)!, due);
  await page.locator(`[data-change="${wrongAmount}"]`).click();
  await expect.poll(async () => (await hook<{ attempt: number }>(page, 'state')).attempt).toBe(2);
  const after = await readSave(page);
  expect(after.words.kuai_money).toMatchObject({ level: 0, seen: 1 });
  for (const l of order.lines) expect(after.words[l.wordId]).toBeUndefined();
});

test('change choices say 两块, never 二块 or 零块', async ({ page }) => {
  await startDay(page, 'paying');
  await fillTray(page);
  await page.getByTestId('serve').click();
  await expect(page.locator('[data-change]')).toHaveCount(4);
  const texts = await page.locator('[data-change] .hanzi').allTextContents();
  for (const t of texts) { expect(t).not.toBe('二块'); expect(t).not.toBe('零块'); }
  const two = page.locator('[data-change="2"] .hanzi');
  if (await two.count()) await expect(two).toHaveText('两块');
});

test('a greeting customer is answered with a reply', async ({ page }) => {
  await startDay(page, 'greeting');
  const order = await hook<{ kind: string; reply: { options: string[]; answer: string } }>(page, 'order');
  expect(order.kind).toBe('greeting');
  await expect(page.locator('[data-reply]')).toHaveCount(3);
  await page.locator(`[data-reply="${order.reply.answer}"]`).click();
  await expect.poll(async () => (await hook<{ served: number }>(page, 'state')).served).toBe(1);
  await expect(page.getByTestId('coins')).toHaveText('2');
});

test('a timed customer needs the clock set to the right hour', async ({ page }) => {
  await startDay(page, 'timed');
  const order = await hook<{ kind: string; readyAt: number }>(page, 'order');
  expect(order.kind).toBe('timed');
  await fillTray(page);
  await page.getByTestId('serve').click();
  await expect(page.getByTestId('clock-hour')).toBeVisible();
  await expect(page.getByTestId('clock-hour')).toHaveAttribute('data-hour', '12');
  for (let i = 0; i < order.readyAt; i++) await page.getByTestId('clock-plus').click();   // 12 → 1 … → readyAt
  await expect(page.getByTestId('clock-hour')).toHaveAttribute('data-hour', String(order.readyAt));
  await page.getByTestId('clock-minus').click();
  await page.getByTestId('clock-plus').click();
  await page.getByTestId('serve').click();
  await expect.poll(async () => (await hook<{ served: number }>(page, 'state')).served).toBe(1);
});

test('rush hour opens on day 3, keeps the day and records a best', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await openStall(page);
  await expect(page.getByTestId('start-rush')).toBeDisabled();

  const save = newSave();
  save.stall.day = 3;
  await seed(page, save);
  await openStall(page);
  await expect(page.getByTestId('start-rush')).toBeEnabled();
  await page.evaluate(() => (window as any).__stall.force('plain'));
  await page.getByTestId('start-rush').click();
  await fillTray(page);
  await page.getByTestId('serve').click();
  await expect.poll(async () => (await hook<{ served: number }>(page, 'state')).served).toBe(1);
  await finishDayByLosing(page);
  const after = await readSave(page);
  expect(after.stall.day).toBe(3);
  expect(after.stall.rushBest).toBe(1);
});

test('quitting rush hour part way still keeps a new best', async ({ page }) => {
  const save = newSave();
  save.stall.day = 3;
  await seed(page, save);
  await openStall(page);
  await page.evaluate(() => (window as any).__stall.force('plain'));
  await page.getByTestId('start-rush').click();
  await fillTray(page);
  await page.getByTestId('serve').click();
  await expect.poll(async () => (await hook<{ served: number }>(page, 'state')).served).toBe(1);
  await page.getByTestId('pause').click();
  await page.getByTestId('paused-menu').click();
  await expect(page.locator('[data-game=stall]')).toBeVisible();
  expect((await readSave(page)).stall.rushBest).toBe(1);
});

test('the day summary counts earnings in 块', async ({ page }) => {
  await startDay(page);
  await finishDayByLosing(page);
  await expect(page.getByTestId('summary')).toContainText('Earned 0 块');
  await expect(page.getByTestId('summary')).not.toContainText('¥');
});

test('menu buttons drop their picture once a word is strong', async ({ page }) => {
  const save = newSave();
  const [strong, weak] = save.stall.menu;
  save.words = { [strong]: { level: 3, seen: 3, lastSeen: 1, due: 1, taught: true } };
  save.stall.menu = [...save.stall.menu, 'not_a_word'];
  await seed(page, save);
  await openStall(page);
  await page.getByTestId('start-day').click();
  await expect(page.locator(`[data-menu="${strong}"] svg`)).toHaveCount(0);
  await expect(page.locator(`[data-menu="${weak}"] svg`)).toHaveCount(1);
  await expect(page.locator('[data-menu="not_a_word"]')).toHaveCount(0);
});

test('hiding the page pauses the day and patience', async ({ page }) => {
  await startDay(page);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByTestId('paused')).toBeVisible();
  const before = (await hook<{ patienceLeft: number }>(page, 'state')).patienceLeft;
  await page.waitForTimeout(1000);
  expect((await hook<{ patienceLeft: number }>(page, 'state')).patienceLeft).toBe(before);
  await page.getByTestId('paused').click();
  await expect.poll(async () => (await hook<{ patienceLeft: number }>(page, 'state')).patienceLeft).toBeLessThan(before);
});

test('the test hook only exists with ?test=1', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/');
  await openStall(page);
  expect(await page.evaluate(() => '__stall' in window)).toBe(false);
});

async function smallTargets(page: Page): Promise<string[]> {
  return page.locator('#app').evaluate(app =>
    Array.from(app.querySelectorAll('button, [role=button], a, input'))
      .map(b => ({ b, r: b.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && (r.width < 48 || r.height < 48))
      .map(({ b, r }) => `${b.outerHTML.slice(0, 80)} ${r.width}x${r.height}`));
}

test('no emoji on the stall or shop screens, and tap targets are big', async ({ page }) => {
  const emoji = /\p{Extended_Pictographic}/u;
  const save = newSave();
  save.coins = 500;
  await seed(page, save);
  await openStall(page);
  expect(await page.locator('#app').innerText()).not.toMatch(emoji);
  expect(await smallTargets(page)).toEqual([]);
  await page.getByTestId('start-day').click();
  await page.locator('[data-menu]').first().click();
  expect(await page.locator('#app').innerText()).not.toMatch(emoji);
  expect(await smallTargets(page)).toEqual([]);
  await finishDayByLosing(page);
  expect(await page.locator('#app').innerText()).not.toMatch(emoji);
  await page.getByTestId('summary-again').click();
  await expect(page.getByTestId('shop-screen')).toBeVisible();
  expect(await page.locator('#app').innerText()).not.toMatch(emoji);
  expect(await smallTargets(page)).toEqual([]);
  await page.getByTestId('shop-done').click();
  await expect(page.getByTestId('menu-screen')).toBeVisible();
});

test('back button leaves the stall', async ({ page }) => {
  await startDay(page);
  await page.getByTestId('back-to-menu').click();
  await expect(page.getByTestId('menu-screen')).toBeVisible();
});
