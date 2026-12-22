import { test, expect, type Page } from '@playwright/test';
import { WORDS } from '../../src/core/words';
import { newSave } from '../../src/core/progress';

const KEY = 'zh-games-v1';

async function seed(page: Page, save: object): Promise<void> {
  await page.goto('/Offline-Basic-Chinese/');
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(save)] as const);
  await page.reload();
}

async function readSave(page: Page): Promise<ReturnType<typeof newSave>> {
  return page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? 'null'), KEY);
}

test('menu shows four games, streak and word count', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/');
  await expect(page.getByTestId('menu-screen')).toBeVisible();
  await expect(page.locator('[data-game]')).toHaveCount(4);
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

test('all four games are playable and none is coming soon', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/');
  for (const game of ['falling', 'stall', 'journey', 'numbers']) {
    const card = page.locator(`[data-game=${game}]`);
    await expect(card).toBeEnabled();
    await expect(card).not.toContainText('Coming soon');
  }
  await expect(page.locator('[data-game=falling]')).toContainText('Best 0');
  await expect(page.locator('[data-game=stall]')).toContainText('Day 1');
  await expect(page.locator('[data-game=journey]')).toContainText('Stage 1 of 12');
  await expect(page.locator('[data-game=numbers]')).toContainText('Level 1 of 6');
  await page.locator('[data-game=journey]').click();
  await expect(page.getByTestId('journey-screen')).toBeVisible();
});

test('settings persist across reload', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/');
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
  await page.goto('/Offline-Basic-Chinese/');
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
  await page.goto('/Offline-Basic-Chinese/');
  expect(await page.locator('#app').innerText()).not.toMatch(emoji);
  await page.getByTestId('open-words').click();
  expect(await page.locator('#app').innerText()).not.toMatch(emoji);
  await page.getByTestId('back-to-menu').click();
  await page.getByTestId('open-settings').click();
  expect(await page.locator('#app').innerText()).not.toMatch(emoji);
  await page.getByTestId('reset').click();
  expect(await page.locator('#app').innerText()).not.toMatch(emoji);
});

/** Pretends a Chinese voice is installed. */
async function fakeVoice(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const voice = { lang: 'zh-CN', name: 'Test voice', default: true, localService: true, voiceURI: 'test' };
    const synth = { getVoices: () => [voice], speak() {}, cancel() {}, addEventListener() {}, removeEventListener() {}, speaking: false, pending: false };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  });
}

/** Pretends the device has no voices at all. */
async function noVoice(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const synth = { getVoices: () => [], speak() {}, cancel() {}, addEventListener() {}, removeEventListener() {}, speaking: false, pending: false };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  });
}

test('settings explain when sound is off or no Chinese voice exists', async ({ page }) => {
  await noVoice(page);
  await page.goto('/Offline-Basic-Chinese/');
  await page.getByTestId('open-settings').click();
  await expect(page.getByTestId('sound-hint')).toHaveText(
    'No Chinese voice found on this device: tone practice is skipped. See Settings > Accessibility > Spoken Content > Voices.');
  await page.getByTestId('sound-toggle').click();
  await expect(page.getByTestId('sound-hint')).toHaveText('Sound is off: listening tasks become reading, tone practice is skipped.');
});

test('with a working voice there is no sound hint or banner', async ({ page }) => {
  await fakeVoice(page);
  await page.goto('/Offline-Basic-Chinese/');
  await page.waitForTimeout(1800);   // longer than the menu waits for voices to load
  await expect(page.getByTestId('sound-banner')).toHaveCount(0);
  await page.getByTestId('open-settings').click();
  await expect(page.getByTestId('settings-screen')).toBeVisible();
  await expect(page.getByTestId('sound-hint')).toHaveCount(0);
});

test('the menu explains missing sound once, and remembers it', async ({ page }) => {
  await noVoice(page);
  await page.goto('/Offline-Basic-Chinese/');
  await expect(page.getByTestId('sound-banner')).toContainText('No Chinese voice found on this device');
  expect((await readSave(page)).settings.soundHintSeen).toBe(true);
  await page.getByTestId('sound-banner-ok').click();
  await expect(page.getByTestId('sound-banner')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('menu-screen')).toBeVisible();
  await page.waitForTimeout(1800);
  await expect(page.getByTestId('sound-banner')).toHaveCount(0);
});

test('with sound off the menu note shows at once', async ({ page }) => {
  const save = newSave();
  save.settings.sound = false;
  await seed(page, save);
  await expect(page.getByTestId('sound-banner')).toHaveText(/Sound is off: listening tasks become reading, tone practice is skipped\./);
});

test('test sound button reports what the device says', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/');
  await page.getByTestId('open-settings').click();
  await page.getByTestId('sound-test').click();
  await expect(page.getByTestId('sound-status')).toContainText('voice:');
  await expect(page.getByTestId('sound-status')).toContainText('beeps');
});

test('a test sound result still shows after a setting is changed mid-test', async ({ page }) => {
  await page.addInitScript(() => {
    // a speech engine that only reports back when told to
    const w = window as unknown as { __utter?: SpeechSynthesisUtterance };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
      speaking: false, pending: false, getVoices: () => [], cancel() {}, addEventListener() {},
      speak(u: SpeechSynthesisUtterance) { w.__utter = u; },
    } });
  });
  await page.goto('/Offline-Basic-Chinese/');
  await page.getByTestId('open-settings').click();
  await page.getByTestId('sound-test').click();
  await expect(page.getByTestId('sound-status')).toContainText('voice: asked');
  await page.getByTestId('pinyin-always').click();
  await page.evaluate(() => {
    const u = (window as unknown as { __utter: SpeechSynthesisUtterance }).__utter;
    u.onend?.(new Event('end') as SpeechSynthesisEvent);
  });
  await expect(page.getByTestId('sound-status')).toContainText('voice: finished');
});
