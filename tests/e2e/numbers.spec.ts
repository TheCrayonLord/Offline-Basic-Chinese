import { test, expect, type Page } from '@playwright/test';
import { newSave } from '../../src/core/progress';
import { readInt } from '../../src/games/numbers/logic';

const KEY = 'zh-games-v1';
type Save = ReturnType<typeof newSave>;
const EMOJI = /\p{Extended_Pictographic}/u;

async function seed(page: Page, save: Save): Promise<void> {
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(save)] as const);
  await page.reload();
}

const readSave = (page: Page): Promise<Save> => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? 'null'), KEY);

/** Pretends a Chinese voice is installed, and keeps what was spoken in `window.__spoken`. */
async function fakeVoice(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const spoken: string[] = [];
    (window as any).__spoken = spoken;
    const voice = { lang: 'zh-CN', name: 'Test voice', default: true, localService: true, voiceURI: 'test' };
    const synth = {
      getVoices: () => [voice], speak(u: { text: string }) { spoken.push(u.text); }, cancel() {},
      addEventListener() {}, removeEventListener() {},
    };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    // the real utterance class refuses a voice that is not the browser's own
    (window as any).SpeechSynthesisUtterance = class { text: string; constructor(text: string) { this.text = text; } };
  });
}
/** What the app has said so far, without the silent utterance that unlocks speech. */
const spoken = (page: Page): Promise<string[]> =>
  page.evaluate(() => ((window as any).__spoken as string[]).filter(t => t !== ''));

async function openLevels(page: Page): Promise<void> {
  await page.locator('[data-game=numbers]').click();
  await expect(page.getByTestId('numbers-screen')).toBeVisible();
}

async function startLevel(page: Page, level: number): Promise<void> {
  await page.getByTestId(`numbers-level-${level}`).click();
  await expect(page.getByTestId('numbers-question')).toHaveAttribute('data-state', 'ask');
}

const KEY_NAME: Record<string, string> = { '.': 'dot', ':': 'colon' };

async function typeDigits(page: Page, text: string): Promise<void> {
  for (const c of text) await page.getByTestId(`numbers-key-${KEY_NAME[c] ?? c}`).click();
}

interface Seen { kind: string; digits: string }

/** Answers the question on screen, rightly or wrongly, and returns what it was. */
async function answer(page: Page, right: boolean): Promise<Seen> {
  const q = page.getByTestId('numbers-question');
  await expect(q).toHaveAttribute('data-state', 'ask');
  const kind = (await q.getAttribute('data-kind')) ?? '';
  const digits = (await q.getAttribute('data-digits')) ?? '';
  if (kind === 'pick') {
    const correct = await page.evaluate(() => (window as any).__numbers.answerIndex() as number);
    await page.getByTestId(`numbers-choice-${right ? correct : (correct + 1) % 4}`).click();
  } else {
    await typeDigits(page, right ? digits : `${digits}1`);
    await page.getByTestId('numbers-key-ok').click();
  }
  return { kind, digits };
}

/** Answers everything correctly until the summary shows; `each` sees every question first. */
async function playRound(page: Page, each?: (kind: string) => Promise<void> | void): Promise<number> {
  const ready = page.locator('[data-testid=summary], [data-testid=numbers-question][data-state=ask]').first();
  for (let i = 0; i < 30; i++) {
    await expect(ready).toBeVisible();
    if (await page.getByTestId('summary').count()) return i;
    const n = await page.getByTestId('numbers-question').getAttribute('data-n');
    const { kind } = await answer(page, true);
    await each?.(kind);
    // the next question (or the summary) replaces this one
    await expect(page.locator(`[data-testid=numbers-question][data-n="${n}"]`)).toHaveCount(0);
  }
  throw new Error('round did not end');
}

async function smallTargets(page: Page, min: number, scope = '#app'): Promise<string[]> {
  return page.locator(scope).evaluate((el, m) =>
    Array.from(el.querySelectorAll('button'))
      .map(b => ({ b, r: b.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && (r.width < 48 || r.height < m))
      .map(({ b, r }) => `${b.outerHTML.slice(0, 80)} ${r.width}x${r.height}`), min);
}

/** True when the page is taller than the window, i.e. the screen would scroll. */
const scrolls = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight + 1);

test('the menu has a Numbers card that opens the level list', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/?test=1');
  const card = page.locator('[data-game=numbers]');
  await expect(card).toBeEnabled();
  await expect(card).toContainText('数字');
  await expect(card).toContainText('Numbers');
  await expect(card).toContainText('Level 1 of 6');
  await openLevels(page);
  for (let n = 1; n <= 6; n++) await expect(page.getByTestId(`numbers-level-${n}`)).toBeVisible();
  await expect(page.getByTestId('numbers-level-1')).toBeEnabled();
  await expect(page.getByTestId('numbers-level-1')).toContainText('0 / 10');
  await expect(page.getByTestId('numbers-level-2')).toBeDisabled();
  await expect(page.getByTestId('numbers-level-2')).toContainText('Get 8 of 10 on level 1');
  await expect(page.getByTestId('numbers-level-6')).toBeDisabled();
  await expect(page.getByTestId('numbers-level-6')).toContainText('Get 8 of 10 on level 5');
  expect(EMOJI.test(await page.locator('#app').innerText())).toBe(false);
  expect(await smallTargets(page, 48)).toEqual([]);
  await page.getByTestId('back-to-menu').click();
  await expect(page.getByTestId('menu-screen')).toBeVisible();
});

test('ten right answers pass level 1, open level 2 and are saved', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await openLevels(page);
  await startLevel(page, 1);
  await expect(page.getByTestId('numbers-progress')).toHaveText('1 / 10');
  expect(await playRound(page)).toBe(10);
  const summary = page.getByTestId('summary');
  await expect(summary).toContainText('Level 1 passed');
  await expect(summary).toContainText('Best 10 / 10');
  await expect(summary).toContainText('Next level opened');
  expect(EMOJI.test(await summary.innerText())).toBe(false);
  expect((await readSave(page)).numbers).toEqual({ level: 2, best: [10, 0, 0, 0, 0, 0] });

  await page.getByTestId('summary-menu').click();
  await expect(page.locator('[data-game=numbers]')).toContainText('Level 2 of 6');
  await page.reload();
  await openLevels(page);
  await expect(page.getByTestId('numbers-level-1')).toContainText('10 / 10');
  await expect(page.getByTestId('numbers-level-2')).toBeEnabled();
  await expect(page.getByTestId('numbers-level-3')).toBeDisabled();
});

test('a wrong answer shows the right reading and the question comes back', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await openLevels(page);
  await startLevel(page, 1);
  const missed = await answer(page, false);
  const panel = page.getByTestId('numbers-feedback');
  await expect(panel).toBeVisible();
  const reading = readInt(Number(missed.digits));
  await expect(panel).toContainText(missed.digits);
  await expect(panel).toContainText(reading.hanzi);
  await expect(panel).toContainText(reading.pinyin);   // shown although the pinyin setting is "after a mistake"
  await expect(page.getByTestId('numbers-question')).toHaveAttribute('data-state', 'wrong');
  expect(await scrolls(page)).toBe(false);
  await page.getByTestId('numbers-next').click();
  await expect(page.getByTestId('numbers-progress')).toHaveText('2 / 11');

  // nine more right answers, then the missed number again as the eleventh question
  for (let i = 2; i <= 10; i++) {
    await expect(page.getByTestId('numbers-progress')).toHaveText(`${i} / 11`);
    await answer(page, true);
  }
  await expect(page.getByTestId('numbers-progress')).toHaveText('11 / 11');
  await expect(page.getByTestId('numbers-question')).toHaveAttribute('data-digits', missed.digits);
  await answer(page, true);
  const summary = page.getByTestId('summary');
  await expect(summary).toContainText('Level 1 passed');
  await expect(summary).toContainText('9 / 10');
  await expect(page.getByTestId('numbers-missed')).toContainText(reading.hanzi);
  expect((await readSave(page)).numbers).toEqual({ level: 2, best: [9, 0, 0, 0, 0, 0] });
});

test('a round below the pass mark keeps the next level locked', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await openLevels(page);
  await startLevel(page, 1);
  for (let i = 0; i < 3; i++) {
    await answer(page, false);
    await page.getByTestId('numbers-next').click();
  }
  await expect(page.getByTestId('numbers-progress')).toHaveText('4 / 13');
  await playRound(page);
  const summary = page.getByTestId('summary');
  await expect(summary).toContainText('Level 1: 7 / 10');
  await expect(summary).not.toContainText('Next level opened');
  expect((await readSave(page)).numbers).toEqual({ level: 1, best: [7, 0, 0, 0, 0, 0] });
  await page.getByTestId('summary-again').click();
  await expect(page.getByTestId('numbers-progress')).toHaveText('1 / 10');
});

test('OK needs something typed, and delete takes it away', async ({ page }) => {
  const save = newSave();
  save.numbers = { level: 2, best: [8, 0, 0, 0, 0, 0] };
  await seed(page, save);   // no voice here, so no listening questions
  await openLevels(page);
  await startLevel(page, 2);
  const q = page.getByTestId('numbers-question');
  for (let i = 0; i < 12 && (await q.getAttribute('data-kind')) === 'pick'; i++) {
    const n = await q.getAttribute('data-n');
    await answer(page, true);
    await expect(page.locator(`[data-testid=numbers-question][data-n="${n}"]`)).toHaveCount(0);
  }
  await expect(q).toHaveAttribute('data-kind', 'read');
  await expect(page.getByTestId('numbers-key-ok')).toBeDisabled();
  await typeDigits(page, '47');
  await expect(page.getByTestId('numbers-typed')).toHaveText('47');
  await expect(page.getByTestId('numbers-key-ok')).toBeEnabled();
  await page.getByTestId('numbers-key-del').click();
  await page.getByTestId('numbers-key-del').click();
  await expect(page.getByTestId('numbers-typed')).toHaveText('');
  await expect(page.getByTestId('numbers-key-ok')).toBeDisabled();
  await expect(page.getByTestId('numbers-key-dot')).toHaveCount(0);
  await expect(page.getByTestId('numbers-key-colon')).toHaveCount(0);
  expect(await smallTargets(page, 56, '[data-testid=numbers-keypad]')).toEqual([]);
  expect(await scrolls(page)).toBe(false);
});

test('level 6 has dot and colon keys and takes prices and times', async ({ page }) => {
  const save = newSave();
  save.numbers = { level: 6, best: [9, 9, 9, 9, 9, 0] };
  await seed(page, save);
  await expect(page.locator('[data-game=numbers]')).toContainText('Level 6 of 6');
  await openLevels(page);
  await expect(page.getByTestId('numbers-level-6')).toBeEnabled();
  await startLevel(page, 6);
  let typed = 0;
  await playRound(page, async kind => { if (kind !== 'pick') typed++; });
  expect(typed).toBeGreaterThan(0);
  await expect(page.getByTestId('summary')).toContainText('Level 6 passed');
  await expect(page.getByTestId('summary')).not.toContainText('Next level opened');
  expect((await readSave(page)).numbers).toEqual({ level: 6, best: [9, 9, 9, 9, 9, 10] });
});

test('the level 6 keypad fits the screen with thumb-sized keys', async ({ page }) => {
  const save = newSave();
  save.numbers = { level: 6, best: [9, 9, 9, 9, 9, 0] };
  await seed(page, save);
  await openLevels(page);
  await startLevel(page, 6);
  const q = page.getByTestId('numbers-question');
  for (let i = 0; i < 12 && (await q.getAttribute('data-kind')) === 'pick'; i++) {
    const n = await q.getAttribute('data-n');
    await answer(page, true);
    await expect(page.locator(`[data-testid=numbers-question][data-n="${n}"]`)).toHaveCount(0);
  }
  await expect(page.getByTestId('numbers-key-dot')).toBeVisible();
  await expect(page.getByTestId('numbers-key-colon')).toBeVisible();
  expect(await smallTargets(page, 56, '[data-testid=numbers-keypad]')).toEqual([]);
  expect(await scrolls(page)).toBe(false);
  await typeDigits(page, '3.5');
  await expect(page.getByTestId('numbers-typed')).toHaveText('3.5');
});

test('with sound off no question asks to listen', async ({ page }) => {
  await fakeVoice(page);
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await page.getByTestId('open-settings').click();
  await page.getByTestId('sound-toggle').click();
  await expect(page.getByTestId('sound-toggle')).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('back-to-menu').click();
  await openLevels(page);
  await startLevel(page, 1);
  const kinds: string[] = [];
  await playRound(page, kind => { kinds.push(kind); });
  expect(kinds).toHaveLength(10);
  expect(kinds).not.toContain('listen');
  await expect(page.getByTestId('numbers-hear')).toHaveCount(0);
  expect(await spoken(page)).toEqual([]);
});

test('a listening question speaks the number, again on tap, and hides the characters', async ({ page }) => {
  await fakeVoice(page);
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await openLevels(page);
  const q = page.getByTestId('numbers-question');
  // one question in three listens; a few rounds are certain to bring one
  for (let i = 0; i < 80; i++) {
    if (await page.getByTestId('summary').count()) await page.getByTestId('summary-again').click();
    else if (!(await q.count())) await page.getByTestId('numbers-level-1').click();
    await expect(q).toHaveAttribute('data-state', 'ask');
    if ((await q.getAttribute('data-kind')) === 'listen') break;
    const n = await q.getAttribute('data-n');
    await answer(page, true);
    await expect(page.locator(`[data-testid=numbers-question][data-n="${n}"]`)).toHaveCount(0);
  }
  await expect(q).toHaveAttribute('data-kind', 'listen');
  const hanzi = readInt(Number(await q.getAttribute('data-digits'))).hanzi;
  await expect.poll(async () => (await spoken(page)).at(-1)).toBe(hanzi);
  await expect(page.getByTestId('numbers-prompt')).not.toContainText(hanzi);
  const before = (await spoken(page)).length;
  await page.getByTestId('numbers-hear').click();
  await expect.poll(async () => (await spoken(page)).length).toBe(before + 1);
  expect((await spoken(page)).at(-1)).toBe(hanzi);
  expect(await scrolls(page)).toBe(false);
});

test('pinyin under the characters follows the setting', async ({ page }) => {
  const save = newSave();
  save.settings.pinyin = 'always';
  await seed(page, save);
  await openLevels(page);
  await startLevel(page, 1);
  const q = page.getByTestId('numbers-question');
  for (let i = 0; i < 12 && (await q.getAttribute('data-kind')) !== 'read'; i++) {
    const n = await q.getAttribute('data-n');
    await answer(page, true);
    await expect(page.locator(`[data-testid=numbers-question][data-n="${n}"]`)).toHaveCount(0);
  }
  const reading = readInt(Number(await q.getAttribute('data-digits')));
  await expect(page.getByTestId('numbers-prompt')).toContainText(reading.hanzi);
  await expect(page.getByTestId('numbers-prompt')).toContainText(reading.pinyin);

  await page.getByTestId('back-to-menu').click();
  await page.getByTestId('back-to-menu').click();
  await page.getByTestId('open-settings').click();
  await page.getByTestId('pinyin-mistake').click();
  await page.getByTestId('back-to-menu').click();
  await openLevels(page);
  await startLevel(page, 1);
  for (let i = 0; i < 12 && (await q.getAttribute('data-kind')) !== 'read'; i++) {
    const n = await q.getAttribute('data-n');
    await answer(page, true);
    await expect(page.locator(`[data-testid=numbers-question][data-n="${n}"]`)).toHaveCount(0);
  }
  await expect(page.getByTestId('numbers-prompt').locator('.pinyin')).toHaveCount(0);
});

test('time running out counts as a miss and shows the answer', async ({ page }) => {
  await page.clock.install();
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await openLevels(page);
  await startLevel(page, 1);
  const digits = await page.getByTestId('numbers-question').getAttribute('data-digits');
  await page.clock.fastForward(11_000);
  await expect(page.getByTestId('numbers-feedback')).toHaveCount(0);
  await page.clock.fastForward(1_500);
  await expect(page.getByTestId('numbers-feedback')).toBeVisible();
  await expect(page.getByTestId('numbers-feedback')).toContainText(readInt(Number(digits)).hanzi);
  // the answer stays up for as long as it is being read: no timer runs behind it
  await page.clock.fastForward(60_000);
  await expect(page.getByTestId('numbers-feedback')).toBeVisible();
  await page.getByTestId('numbers-next').click();
  await expect(page.getByTestId('numbers-progress')).toHaveText('2 / 11');
});

test('leaving in the middle of a question stops its timer', async ({ page }) => {
  await fakeVoice(page);
  await page.clock.install();
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await openLevels(page);
  await startLevel(page, 1);
  await page.getByTestId('back-to-menu').click();           // back to the level list
  await expect(page.getByTestId('numbers-level-1')).toBeVisible();
  const atList = (await spoken(page)).length;
  await page.clock.fastForward(30_000);
  await expect(page.getByTestId('numbers-feedback')).toHaveCount(0);
  await expect(page.getByTestId('numbers-level-1')).toBeVisible();
  expect((await spoken(page)).length).toBe(atList);         // a timeout would have spoken the answer

  await startLevel(page, 1);
  await page.getByTestId('back-to-menu').click();
  await page.getByTestId('back-to-menu').click();           // and out to the menu
  await expect(page.getByTestId('menu-screen')).toBeVisible();
  const atMenu = (await spoken(page)).length;
  await page.clock.fastForward(30_000);
  await expect(page.getByTestId('menu-screen')).toBeVisible();
  expect((await spoken(page)).length).toBe(atMenu);
  // nothing was recorded for the abandoned rounds
  expect((await readSave(page)).numbers).toEqual({ level: 1, best: [0, 0, 0, 0, 0, 0] });
});

test('after a pass the summary button goes on to the next level', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await openLevels(page);
  await startLevel(page, 1);
  await playRound(page);
  await expect(page.getByTestId('summary-again')).toHaveText(/Next level/);
  await page.getByTestId('summary-again').click();
  await expect(page.locator('.topbar-title')).toHaveText('Level 2');
  await expect(page.getByTestId('numbers-progress')).toHaveText('1 / 10');
});

test('a second tap in the same place does not dismiss the correction', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await openLevels(page);
  await startLevel(page, 1);
  await answer(page, false);
  const next = page.getByTestId('numbers-next');
  await expect(next).toBeDisabled();
  await next.click({ force: true });
  await expect(page.getByTestId('numbers-feedback')).toBeVisible();
  await expect(next).toBeEnabled();
  await next.click();
  await expect(page.getByTestId('numbers-progress')).toHaveText('2 / 11');
});
