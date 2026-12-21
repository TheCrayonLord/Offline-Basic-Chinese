import { test, expect, type Page } from '@playwright/test';
import { newSave } from '../../src/core/progress';

const KEY = 'zh-games-v1';
type Save = ReturnType<typeof newSave>;
const EMOJI = /\p{Extended_Pictographic}/u;

async function seed(page: Page, save: Save): Promise<void> {
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(save)] as const);
  await page.reload();
}

const readSave = (page: Page): Promise<Save> => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? 'null'), KEY);
const hook = <T>(page: Page, fn: string): Promise<T> => page.evaluate(f => (window as any).__journey[f](), fn);

/** Pretends a Chinese voice is installed so the app treats the device as able to speak. */
async function fakeVoice(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const voice = { lang: 'zh-CN', name: 'Test voice', default: true, localService: true, voiceURI: 'test' };
    const synth = { getVoices: () => [voice], speak() {}, cancel() {}, addEventListener() {}, removeEventListener() {} };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  });
}

async function openMap(page: Page): Promise<void> {
  await page.locator('[data-game=journey]').click();
  await expect(page.getByTestId('journey-map')).toBeVisible();
}

async function smallTargets(page: Page): Promise<string[]> {
  return page.locator('#app').evaluate(app =>
    Array.from(app.querySelectorAll('button, [role=button], a, input'))
      .map(b => ({ b, r: b.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && (r.width < 48 || r.height < 48))
      .map(({ b, r }) => `${b.outerHTML.slice(0, 80)} ${r.width}x${r.height}`));
}

/**
 * Answers every encounter with the hook's correct or wrong choice until the summary shows.
 * `each` runs once per answer, while the encounter is waiting for input.
 */
async function playStage(page: Page, pick: 'correctChoice' | 'wrongChoice', each?: () => Promise<void>): Promise<void> {
  const ready = page.locator('[data-testid=summary], [data-testid=encounter][data-ready=true]').first();
  for (let i = 0; i < 60; i++) {
    await expect(ready).toBeVisible({ timeout: 10_000 });
    if (await page.getByTestId('summary').count()) return;
    if (each) await each();
    const type = (await hook<{ type: string }>(page, 'encounter')).type;
    if (type === 'gift') await page.getByTestId('gift-ok').click();
    else await page.locator(`[data-choice="${await hook<string | number>(page, pick)}"]`).click();
  }
  throw new Error('stage did not end');
}

test('stage 1 is open and stage 2 locked on a fresh save', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await openMap(page);
  await expect(page.getByTestId('journey-screen')).toBeVisible();
  await expect(page.locator('[data-stage]')).toHaveCount(12);
  await expect(page.locator('[data-stage="1"]')).toHaveAttribute('data-locked', 'false');
  await expect(page.locator('[data-stage="2"]')).toHaveAttribute('data-locked', 'true');
  await expect(page.locator('[data-stage="12"]')).toHaveAttribute('data-locked', 'true');
  await page.locator('[data-stage="2"]').click({ force: true });
  await expect(page.getByTestId('journey-map')).toBeVisible();
  await expect(page.getByTestId('encounter')).toHaveCount(0);
  await page.getByTestId('back-to-menu').click();
  await expect(page.getByTestId('menu-screen')).toBeVisible();
});

test('clearing stage 1 with the hook unlocks stage 2 and shows three stars', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await openMap(page);
  await page.locator('[data-stage="1"]').click();
  await expect(page.getByTestId('encounter')).toBeVisible();
  await expect(page.getByTestId('hearts')).toHaveAttribute('data-hearts', '3');
  await playStage(page, 'correctChoice');

  await expect(page.getByTestId('summary')).toContainText(/clear/i);
  const save = await readSave(page);
  expect(save.journey.stage).toBe(2);
  expect(save.journey.stars[0]).toBe(3);
  expect(Object.keys(save.words).length).toBeGreaterThan(0);
  expect(Object.values(save.words).every(w => w.seen > 0)).toBe(true);

  await page.getByTestId('summary-again').click();
  await expect(page.getByTestId('journey-map')).toBeVisible();
  await expect(page.locator('[data-stage="1"]')).toHaveAttribute('data-stars', '3');
  await expect(page.locator('[data-stage="2"]')).toHaveAttribute('data-locked', 'false');
  await expect(page.locator('[data-stage="3"]')).toHaveAttribute('data-locked', 'true');
});

test('three wrong answers fail the stage and leave stage 2 locked', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await openMap(page);
  await page.locator('[data-stage="1"]').click();
  let answers = 0;
  await playStage(page, 'wrongChoice', async () => { answers++; });
  expect(answers).toBe(3);
  await expect(page.getByTestId('summary')).toContainText(/fail|try/i);
  const save = await readSave(page);
  expect(save.journey.stage).toBe(1);
  expect(save.journey.stars[0] ?? 0).toBe(0);
  await page.getByTestId('summary-again').click();
  await expect(page.locator('[data-stage="1"]')).toHaveAttribute('data-stars', '0');
  await expect(page.locator('[data-stage="2"]')).toHaveAttribute('data-locked', 'true');
});

test('a wrong answer shows the right one with its pinyin and costs a heart', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await openMap(page);
  await page.locator('[data-stage="1"]').click();
  await expect(page.locator('[data-testid=encounter][data-ready=true]')).toBeVisible();
  const right = await hook<string>(page, 'correctChoice');
  await page.locator(`[data-choice="${await hook<string>(page, 'wrongChoice')}"]`).click();
  await expect(page.locator(`[data-choice="${right}"]`)).toHaveClass(/is-right/);
  await expect(page.getByTestId('feedback')).toBeVisible();
  await expect(page.getByTestId('feedback').locator('.pinyin')).toBeVisible();
  await expect(page.getByTestId('hearts')).toHaveAttribute('data-hearts', '2');
  const save = await readSave(page);
  expect(save.words[right].seen).toBe(1);
});

test('with sound off no tone bridge is shown across a whole stage', async ({ page }) => {
  await fakeVoice(page);
  const save = newSave();
  save.settings.sound = false;
  save.journey = { stage: 3, stars: [3, 3] };
  await seed(page, save);
  await openMap(page);
  await page.locator('[data-stage="2"]').click();
  const types: string[] = [];
  await playStage(page, 'correctChoice', async () => {
    types.push((await hook<{ type: string }>(page, 'encounter')).type);
    expect(await page.getByTestId('encounter').getAttribute('data-type')).not.toBe('toneBridge');
  });
  expect(types.length).toBeGreaterThan(5);
  expect(types).not.toContain('toneBridge');
  expect(types).toContain('gate');
});

test('no emoji on the map or in any encounter', async ({ page }) => {
  const save = newSave();
  save.journey = { stage: 4, stars: [3, 2, 1] };
  save.openSets = [1, 2, 3, 4];
  await seed(page, save);
  await openMap(page);
  expect(await page.locator('#app').innerText()).not.toMatch(EMOJI);
  expect(await smallTargets(page)).toEqual([]);
  await page.locator('[data-stage="4"]').click();
  const seen = new Set<string>();
  await playStage(page, 'correctChoice', async () => {
    seen.add((await hook<{ type: string }>(page, 'encounter')).type);
    expect(await page.locator('#app').innerText()).not.toMatch(EMOJI);
    expect(await smallTargets(page)).toEqual([]);
  });
  expect(seen).toContain('gift');
  expect(seen).toContain('gate');
  expect(await page.locator('#app').innerText()).not.toMatch(EMOJI);
});

test('inside a stage the back control returns to the map', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await openMap(page);
  await page.locator('[data-stage="1"]').click();
  await expect(page.getByTestId('encounter')).toBeVisible();
  await page.getByTestId('back-to-map').click();
  await expect(page.getByTestId('journey-map')).toBeVisible();
});

test('a gate round that runs out of time costs a heart', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await openMap(page);
  await page.locator('[data-stage="1"]').click();
  const ready = page.locator('[data-testid=encounter][data-ready=true]');
  for (let i = 0; i < 20; i++) {
    await expect(ready).toBeVisible();
    if ((await hook<{ type: string }>(page, 'encounter')).type === 'gate') break;
    await page.locator(`[data-choice="${await hook<string | number>(page, 'correctChoice')}"]`).click();
  }
  await expect(page.getByTestId('gate-timer')).toBeVisible();
  await expect(page.getByTestId('hearts')).toHaveAttribute('data-hearts', '3');
  await expect(page.getByTestId('hearts')).toHaveAttribute('data-hearts', '2', { timeout: 12_000 });
  const run = await hook<{ results: { correct: boolean }[] }>(page, 'run');
  expect(run.results.at(-1)?.correct).toBe(false);
});

test('a hidden page pauses the gate timer', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await openMap(page);
  await page.locator('[data-stage="1"]').click();
  const ready = page.locator('[data-testid=encounter][data-ready=true]');
  for (let i = 0; i < 20; i++) {
    await expect(ready).toBeVisible();
    if ((await hook<{ type: string }>(page, 'encounter')).type === 'gate') break;
    await page.locator(`[data-choice="${await hook<string | number>(page, 'correctChoice')}"]`).click();
  }
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByTestId('paused')).toBeVisible();
  // the timer is frozen: its value stays put across several animation frames and a second of wall time
  const frozen = await hook<number>(page, 'timeLeft');
  expect(frozen).toBeGreaterThan(0);
  await page.evaluate(() => new Promise(r => { let n = 0; const f = () => (++n > 30 ? r(null) : requestAnimationFrame(f)); requestAnimationFrame(f); }));
  await page.waitForTimeout(1000);
  expect(await hook<number>(page, 'timeLeft')).toBe(frozen);
  await expect(page.getByTestId('hearts')).toHaveAttribute('data-hearts', '3');
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });
  await page.getByTestId('resume').click();
  await expect(page.getByTestId('paused')).toHaveCount(0);
  await expect(page.locator('[data-testid=encounter][data-ready=true]')).toBeVisible();
});

test('the swap bubble asks for the thing or for its meaning, as the encounter says', async ({ page }) => {
  test.setTimeout(60_000);   // backstop: normally one stage, part played
  const save = newSave();
  save.journey = { stage: 3, stars: [3, 3] };
  await seed(page, save);
  const ready = page.locator('[data-testid=encounter][data-ready=true]');
  // re-enter stage 2 until it holds a swap of each kind (building a stage is instant; no answers needed)
  let swaps: { ask: string }[] = [];
  await openMap(page);
  for (let tries = 0; tries < 30; tries++) {
    await page.locator('[data-stage="2"]').click();
    await expect(ready).toBeVisible();
    const all = await hook<any[]>(page, 'encounters');
    swaps = all.flatMap(e => (e.type === 'gate' ? e.rounds : [e])).filter(e => e.type === 'swap');
    if (new Set(swaps.map(e => e.ask)).size === 2) break;
    await page.getByTestId('back-to-map').click();
  }
  expect(new Set(swaps.map(e => e.ask))).toEqual(new Set(['want', 'meaning']));
  // answer right until a swap of each kind has been checked on screen
  const checked = new Set<string>();
  for (let i = 0; i < 40 && checked.size < 2; i++) {
    await expect(ready).toBeVisible();
    const t = await hook<any>(page, 'target');
    if (t.type === 'swap') {
      await expect(page.locator(t.inGate ? '.jr-gate-prompt .jr-gate-hanzi' : '.jr-swap .jr-bubble-hanzi'))
        .toHaveText(t.ask === 'want' ? `我要${t.want.hanzi}` : `“${t.want.hanzi}”是什么意思？`);
      checked.add(t.ask);
    }
    if (t.type === 'gift') { await page.getByTestId('gift-ok').click(); continue; }
    await page.locator(`[data-choice="${await hook<string | number>(page, 'correctChoice')}"]`).click();
  }
  expect([...checked].sort()).toEqual(['meaning', 'want']);
});

test('in mistake mode no choice shows pinyin before answering, even after a miss', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/?test=1');
  await openMap(page);
  await page.locator('[data-stage="1"]').click();
  let first = true;
  const ready = page.locator('[data-testid=summary], [data-testid=encounter][data-ready=true]').first();
  for (let i = 0; i < 60; i++) {
    await expect(ready).toBeVisible({ timeout: 10_000 });
    if (await page.getByTestId('summary').count()) break;
    expect(await page.locator('[data-choice] .pinyin').count()).toBe(0);
    const pick = first ? 'wrongChoice' : 'correctChoice';
    first = false;
    await page.locator(`[data-choice="${await hook<string | number>(page, pick)}"]`).click();
  }
  await expect(page.getByTestId('summary')).toBeVisible();
});
