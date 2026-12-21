# Chinese Practice Games Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An offline iPhone Home Screen web app with three Mandarin practice games (Falling Characters, Noodle Stall, Journey) behind one menu, sharing one word list and one progress record.

**Architecture:** A shared core (word data, progress and unlocking, word picker, audio) with no DOM dependencies, and three game modules. Each game splits into pure logic (state in, state out, unit tested) and a thin view that renders it and forwards taps. A service worker precaches everything; there are no runtime network requests.

**Tech Stack:** TypeScript, Vite, vite-plugin-pwa (generateSW), Vitest, Playwright (pre-installed; do not run `playwright install`), GitHub Actions → GitHub Pages.

**Spec:** `docs/superpowers/specs/2026-12-21-chinese-practice-games-design.md`

## Global Constraints

- Base path is `/Offline-Basic-Chinese/` for Vite `base`, manifest `start_url` and `scope`, and service worker scope.
- No runtime network requests. No web fonts, no CDN, no analytics. System font stack with `"PingFang SC"` first for Chinese.
- No UI framework. No audio files; sound effects are synthesised with WebAudio, speech is `speechSynthesis` with `lang = 'zh-CN'`, `rate = 0.8`.
- No emoji as artwork anywhere (menus, food, customers, hearts, coins, stars, scenes). All art is original inline SVG from `src/art/`, in one stylised look: flat shapes, a thick `#2b2118` ink outline with round joins, slightly wobbly hand-cut silhouettes, palette limited to paper `#fff8ee`, ink `#2b2118`, red `#c8442c`, mustard `#e0a526`, jade `#3f8f7b`, dusk blue `#35507a`, and tints of those. Paper-cut / street-market poster feel.
- Simplified characters only. Pinyin always with tone marks, never tone numbers.
- Portrait, one-handed: every tap target at least 48×48 CSS px; respect `env(safe-area-inset-*)`.
- All saved state lives in `localStorage` under the single key `zh-games-v1`.
- Game logic modules must not touch `document`, `window`, `localStorage`, `Date.now()` or `Math.random()` directly: time and randomness are passed in.
- Losing a round never reduces saved progress other than the per-word miss rule.
- Silent play (sound off or no Chinese voice): listening tasks become reading tasks; tone tasks are skipped, never shown with tone marks visible.
- Commit after every task. Commit messages end with the session attribution lines used elsewhere in this repo's history.

## Review Focus

1. **Corrupt or old save** — `localStorage` holds invalid JSON, or a save missing newer fields: the app opens with a fresh or repaired save, never a blank screen. (Task 3)
2. **App backgrounded mid-game** — phone locks during a falling run or with a customer waiting; on return the frame delta is minutes long: nothing lands, no patience is lost, the game resumes paused. (Tasks 7, 10)
3. **Too few open words** — a task needs 3 distractors but the filter leaves fewer words: it shows fewer choices or picks from all words, never repeats the answer, never throws. (Tasks 4, 12)
4. **No Chinese voice, or speech before first tap** — `speechSynthesis` missing, empty voice list, or `speak` throws: games run silent with reading tasks. (Task 5)
5. **Rapid double taps** — tapping serve twice, or two falling characters in the same frame: one result is recorded, not two. (Tasks 7, 10)

## File Structure

```
index.html
vite.config.ts            base, PWA plugin, vitest config
playwright.config.ts      iPhone 14 viewport, webServer = vite preview
public/icons/             icon-180.png, icon-192.png, icon-512.png
.github/workflows/deploy.yml
src/main.ts               boot: load save, init audio, start router
src/styles.css
src/core/types.ts         Word, WordState, Save, Pick, Session
src/core/words/set01.ts … set12.ts, index.ts
src/core/progress.ts      pure: newSave, record, markTaught, openSet, openWord, isOpen, touchStreak
src/core/picker.ts        pure: pickWords, distractors
src/core/store.ts         load, persist (localStorage)
src/core/audio.ts         initAudio, canSpeak, listening, say, sfx
src/core/hanzi.ts         pure: toneOf, toneVariants, numToHanzi, quantity
src/core/rng.ts           mulberry32 seeded RNG
src/art/ui.ts             SVG: hearts, coin, star, flame, speaker, gear, lock, game card art (Task 6)
src/art/food.ts           SVG food and drink art keyed by Word.stall.icon; customers (Task 11)
src/art/journey.ts        SVG scenes, signposts, planks, figures (Task 13)
src/ui/router.ts          screen switching
src/ui/menu.ts, wordsPage.ts, settings.ts, summary.ts
src/games/falling/logic.ts, view.ts
src/games/stall/orders.ts, day.ts, shop.ts, view.ts
src/games/journey/stages.ts, encounters.ts, view.ts
tests/unit/*.test.ts
tests/e2e/*.spec.ts
```

---

## Phase 1 — Shared core, menu, Falling Characters

### Task 1: Scaffold, offline shell, deploy

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `playwright.config.ts`, `index.html`, `src/main.ts`, `src/styles.css`, `public/icons/*`, `.github/workflows/deploy.yml`, `.gitignore`
- Test: `tests/e2e/offline.spec.ts`

**Interfaces:**
- Produces: npm scripts `dev`, `build` (`tsc --noEmit && vite build`), `preview`, `test` (`vitest run`), `e2e` (`playwright test`). `index.html` contains `<div id="app">`. Preview serves at `http://localhost:4173/Offline-Basic-Chinese/`.

- [ ] **Step 1: Write the failing e2e test**

```ts
test('loads, then reloads with the network off', async ({ page, context }) => {
  await page.goto('/Offline-Basic-Chinese/');
  await expect(page.locator('#app')).toContainText('学中文');
  await page.evaluate(() => navigator.serviceWorker.ready);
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
```

- [ ] **Step 2: Run `npm run e2e -- --trace off`** — Expected: FAIL (no project).
- [ ] **Step 3: Scaffold.** `vite.config.ts`: `base: '/Offline-Basic-Chinese/'`; `VitePWA({ registerType: 'autoUpdate', workbox: { globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}'] }, manifest: { name: '学中文', short_name: '学中文', display: 'standalone', orientation: 'portrait', background_color: '#fff8ee', theme_color: '#c8442c', icons: 180/192/512 } })`. `index.html` head: `viewport-fit=cover`, `apple-mobile-web-app-capable`, `apple-touch-icon` → `icons/icon-180.png`. `src/main.ts` renders a heading `学中文` into `#app`. Icons: generate with a Playwright script that screenshots a red rounded square with a white `中` at 180, 192 and 512 px. `playwright.config.ts`: `use: { ...devices['iPhone 14'], baseURL: 'http://localhost:4173' }`, `webServer: { command: 'npm run build && npm run preview', port: 4173 }`.
- [ ] **Step 4: Deploy workflow.** `.github/workflows/deploy.yml`: on push to `main`; jobs: checkout, setup-node 22, `npm ci`, `npm test`, `npm run build`, `actions/upload-pages-artifact` with `path: dist`, `actions/deploy-pages`. Permissions: `pages: write`, `id-token: write`, `contents: read`.
- [ ] **Step 5: Run `npm run e2e -- --trace off`** — Expected: 2 passed.
- [ ] **Step 6: Commit** — `scaffold offline web app shell and Pages deploy`

### Task 2: Types and word data

**Files:**
- Create: `src/core/types.ts`, `src/core/words/set01.ts` … `set12.ts`, `src/core/words/index.ts`
- Test: `tests/unit/words.test.ts`

**Interfaces:**
- Produces:

```ts
export type Tag = 'greeting'|'food'|'drink'|'number'|'measure'|'money'|'family'|'time'|'place'
  |'verb'|'adjective'|'shopping'|'weather'|'body'|'school'|'work'|'travel'|'other';
export type Measure = '个'|'碗'|'杯'|'瓶'|'盘';
export interface Word {
  id: string;            // stable, ascii, e.g. 'mian'
  hanzi: string; pinyin: string; english: string;
  set: number;           // 1..12
  tags: Tag[];
  stall?: { icon: string; measure: Measure; price: number }; // icon = key into src/art food art (Task 11), ascii e.g. 'noodles'; price in whole 块, 1..20
}
export const WORDS: Word[];
export const WORD_BY_ID: Record<string, Word>;
export const SET_NAMES: string[]; // index 0 = set 1
```

Set themes in order: greetings and home; food and drink; numbers and money; family and people; time and dates; places and directions; everyday verbs; describing things; shopping; weather and body; school and work; city and travel.

- [ ] **Step 1: Write the failing test**

```ts
test('about 300 words in 12 sets', () => {
  expect(WORDS.length).toBeGreaterThanOrEqual(280);
  expect(WORDS.length).toBeLessThanOrEqual(320);
  for (let s = 1; s <= 12; s++) {
    const n = WORDS.filter(w => w.set === s).length;
    expect(n).toBeGreaterThanOrEqual(20); expect(n).toBeLessThanOrEqual(30);
  }
});
test('ids and hanzi are unique', () => {
  expect(new Set(WORDS.map(w => w.id)).size).toBe(WORDS.length);
  expect(new Set(WORDS.map(w => w.hanzi)).size).toBe(WORDS.length);
});
test('every word is well formed', () => {
  for (const w of WORDS) {
    expect(w.id).toMatch(/^[a-z0-9_]+$/);
    expect(w.hanzi).toMatch(/^[\u4e00-\u9fff]+$/);
    expect(w.pinyin).not.toMatch(/[0-9]/);
    expect(w.english.length).toBeGreaterThan(0);
    expect(w.tags.length).toBeGreaterThan(0);
  }
});
test('the stall can open on day one', () => {
  const early = WORDS.filter(w => w.set <= 3);
  expect(early.filter(w => w.stall).length).toBeGreaterThanOrEqual(8);
  for (const n of ['一','二','两','三','四','五','六','七','八','九','十','块','个','碗','杯'])
    expect(early.some(w => w.hanzi === n)).toBe(true);
  expect(WORDS.filter(w => w.stall).length).toBeGreaterThanOrEqual(24);
});
test('required phrase words exist', () => {
  for (const h of ['你好','谢谢','再见','不','要','爸爸','妈妈','点','来'])
    expect(WORDS.some(w => w.hanzi === h)).toBe(true);
});
```

- [ ] **Step 2: Run `npx vitest run tests/unit/words.test.ts`** — Expected: FAIL, module not found.
- [ ] **Step 3: Write the data.** All 150 HSK 1 words, about 120 common HSK 2 words, about 30 food and stall words (面, 米饭, 饺子, 包子, 鸡蛋, 汤, 牛奶, 咖啡, 啤酒, 可乐 and similar) placed by theme. Sets 1–3 hold what a Duolingo early-section learner has already met. Pinyin and tone marks must be checked word by word; this file is the product.
- [ ] **Step 4: Run the test** — Expected: PASS.
- [ ] **Step 5: Commit** — `add word list in twelve themed sets`

### Task 3: Progress rules and storage

**Files:**
- Create: `src/core/progress.ts`, `src/core/store.ts`
- Modify: `src/core/types.ts`
- Test: `tests/unit/progress.test.ts`, `tests/unit/store.test.ts`

**Interfaces:**
- Produces (types):

```ts
export interface WordState { level: 0|1|2|3|4|5; seen: number; lastSeen: number; due: number; taught: boolean }
export interface Save {
  version: 1;
  words: Record<string, WordState>;      // absent = never met
  openSets: number[]; earlyWords: string[];
  streak: { count: number; lastDay: string };   // lastDay 'YYYY-MM-DD' local, '' if never
  coins: number;
  stall: { day: number; menu: string[]; upgrades: { patience: number; tray: number }; rushBest: number };
  journey: { stage: number; stars: number[] };  // stage = highest unlocked, 1-based
  fallingBest: number;
  settings: { sound: boolean; pinyin: 'always'|'mistake'|'never' };
}
```

- Produces (functions, all pure, all return a new Save):

```ts
newSave(): Save   // openSets [1,2,3], stall.day 1, stall.menu = first 4 stall words of sets 1-3,
                  // upgrades {patience:0,tray:0}, journey {stage:1,stars:[]}, sound true, pinyin 'mistake'
record(save, wordId, correct: boolean, now: number): Save
markTaught(save, wordId, now): Save     // creates state level 0, taught true, due now
openSet(save, set: number): Save
openWord(save, wordId): Save
isOpen(save, word: Word): boolean       // set in openSets, or id in earlyWords
touchStreak(save, today: string): Save
export const INTERVAL_MS: number[]      // index = level: [0, 10 min, 1 d, 3 d, 7 d, 21 d]
load(): Save; persist(save: Save): void   // store.ts
```

`record` rules: first-ever meeting of a word in sets 1–3 answered correctly → level 3, taught true. First-ever meeting answered wrongly → level 0, taught false (so it is taught next time). Otherwise correct → level + 1 (max 5); wrong → level − 2 (min 0). `due = now + INTERVAL_MS[level]`; wrong → `due = now`. `seen` increments, `lastSeen = now`.

- [ ] **Step 1: Write the failing tests**

```ts
const DAY = 86_400_000, T = 1_800_000_000_000;
test('first correct meeting in sets 1-3 jumps to level 3', () => {
  const s = record(newSave(), SET1_ID, true, T);
  expect(s.words[SET1_ID]).toMatchObject({ level: 3, taught: true, seen: 1, due: T + 3 * DAY });
});
test('first wrong meeting marks the word as needing teaching', () => {
  expect(record(newSave(), SET1_ID, false, T).words[SET1_ID]).toMatchObject({ level: 0, taught: false, due: T });
});
test('a taught word climbs one level per correct answer', () => {
  let s = markTaught(newSave(), SET5_ID, T);
  s = record(s, SET5_ID, true, T); expect(s.words[SET5_ID].level).toBe(1);
  expect(s.words[SET5_ID].due).toBe(T + 600_000);
  for (let i = 0; i < 9; i++) s = record(s, SET5_ID, true, T);
  expect(s.words[SET5_ID].level).toBe(5); expect(s.words[SET5_ID].due).toBe(T + 21 * DAY);
});
test('a miss drops two levels, not below zero, and is due now', () => {
  let s = record(newSave(), SET1_ID, true, T);            // level 3
  s = record(s, SET1_ID, false, T + 5); expect(s.words[SET1_ID]).toMatchObject({ level: 1, due: T + 5 });
  s = record(s, SET1_ID, false, T + 6); expect(s.words[SET1_ID].level).toBe(0);
});
test('record does not mutate its input', () => { const a = newSave(); record(a, SET1_ID, true, T); expect(a.words).toEqual({}); });
test('unlocking', () => {
  const s = newSave(); const w5 = WORD_BY_ID[SET5_ID];
  expect(isOpen(s, w5)).toBe(false);
  expect(isOpen(openWord(s, SET5_ID), w5)).toBe(true);
  expect(isOpen(openSet(s, 5), w5)).toBe(true);
  expect(openSet(openSet(s, 5), 5).openSets.filter(n => n === 5).length).toBe(1);
});
test('streak', () => {
  let s = touchStreak(newSave(), '2026-12-21'); expect(s.streak.count).toBe(1);
  s = touchStreak(s, '2026-12-21'); expect(s.streak.count).toBe(1);
  s = touchStreak(s, '2026-12-22'); expect(s.streak.count).toBe(2);
  s = touchStreak(s, '2026-12-24'); expect(s.streak.count).toBe(1);
});
// store.test.ts (environment: jsdom)
test('round trip', () => { const s = record(newSave(), SET1_ID, true, T); persist(s); expect(load()).toEqual(s); });
test('invalid JSON gives a fresh save', () => { localStorage.setItem('zh-games-v1', '{oops'); expect(load()).toEqual(newSave()); });
test('missing fields are filled from defaults, known fields kept', () => {
  localStorage.setItem('zh-games-v1', JSON.stringify({ version: 1, coins: 7 }));
  const s = load(); expect(s.coins).toBe(7); expect(s.stall.day).toBe(1); expect(s.settings.pinyin).toBe('mistake');
});
test('persist survives a throwing localStorage', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
  expect(() => persist(newSave())).not.toThrow();
});
```

- [ ] **Step 2: Run** `npx vitest run tests/unit/progress.test.ts tests/unit/store.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `progress.ts` and `store.ts`. `load` deep-merges the parsed object over `newSave()`.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** — `add progress rules and saved state`

### Task 4: Word picker

**Files:**
- Create: `src/core/picker.ts`, `src/core/rng.ts`
- Test: `tests/unit/picker.test.ts`

**Interfaces:**
- Consumes: `Save`, `Word`, `isOpen`, `WORDS`.
- Produces:

```ts
export type Rng = () => number;                 // [0,1)
export function mulberry32(seed: number): Rng;
export interface Session { newCount: number }   // games create { newCount: 0 } per play session
export type PickMode = 'teach' | 'check' | 'normal';
export interface Pick { word: Word; mode: PickMode }
export const MAX_NEW_PER_SESSION = 6;
export function pickWords(save: Save, session: Session, n: number, now: number, rng: Rng,
  filter?: (w: Word) => boolean): Pick[];
export function distractors(answer: Word, n: number, save: Save, rng: Rng,
  filter?: (w: Word) => boolean): Word[];
```

`pickWords` considers open words passing `filter`. Order of preference: met words with `due <= now` (lowest level first), then never-met words while `session.newCount < 6` (lowest set first; increments `session.newCount`), then remaining met words by lowest level. Mode: never met and set ≤ 3 → `'check'`; never met and set > 3, or met with `taught === false` → `'teach'`; else `'normal'`. Returns up to `n`, no duplicates, shuffled. `distractors` returns up to `n` distinct words that are not the answer and do not share its `english`, preferring open words sharing a tag with the answer, then any open word, then any word.

- [ ] **Step 1: Write the failing tests**

```ts
test('due words come before new ones', () => { /* save with 3 due + open sets; pick 3 → all three due ids, mode normal */ });
test('no more than six new words per session', () => {
  const session = { newCount: 0 };
  const a = pickWords(newSave(), session, 10, T, rng);
  expect(a.length).toBe(6); expect(session.newCount).toBe(6);
  expect(pickWords(newSave(), session, 10, T, rng).length).toBe(0);
});
test('modes', () => {
  expect(pickWords(newSave(), { newCount: 0 }, 6, T, rng).every(p => p.mode === 'check')).toBe(true);
  const s = openSet({ ...newSave(), openSets: [] }, 5);
  expect(pickWords(s, { newCount: 0 }, 3, T, rng).every(p => p.mode === 'teach')).toBe(true);
  const missed = record(newSave(), SET1_ID, false, T);
  expect(pickWords(missed, { newCount: 0 }, 1, T, rng)[0]).toMatchObject({ word: { id: SET1_ID }, mode: 'teach' });
});
test('closed sets are never picked', () => {
  for (const p of pickWords(newSave(), { newCount: 0 }, 50, T, rng)) expect(p.word.set).toBeLessThanOrEqual(3);
});
test('filter and no duplicates', () => {
  const p = pickWords(newSave(), { newCount: 0 }, 6, T, rng, w => w.tags.includes('food'));
  expect(p.every(x => x.word.tags.includes('food'))).toBe(true);
  expect(new Set(p.map(x => x.word.id)).size).toBe(p.length);
});
test('distractors never include the answer or its meaning, and cope with tiny pools', () => {
  const a = WORD_BY_ID[SET1_ID];
  const d = distractors(a, 3, newSave(), rng);
  expect(d.length).toBe(3); expect(d.some(w => w.id === a.id || w.english === a.english)).toBe(false);
  const tiny = distractors(a, 3, { ...newSave(), openSets: [] }, rng, w => w.id === a.id);
  expect(tiny.length).toBe(3); expect(tiny.some(w => w.id === a.id)).toBe(false);
});
```

- [ ] **Step 2: Run** `npx vitest run tests/unit/picker.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** — `add word picker with new-word limit and teach/check modes`

### Task 5: Hanzi helpers and audio

**Files:**
- Create: `src/core/hanzi.ts`, `src/core/audio.ts`
- Test: `tests/unit/hanzi.test.ts`, `tests/unit/audio.test.ts`

**Interfaces:**
- Produces:

```ts
toneOf(syllable: string): 1|2|3|4|5                 // 5 = neutral
toneVariants(syllable: string): [string, string, string, string]   // 'ma' or 'mǎ' → ['mā','má','mǎ','mà']
isSingleSyllable(word: Word): boolean               // hanzi.length === 1 and toneOf !== 5
numToHanzi(n: number): string                       // 0..999
quantity(n: number, measure: string): string        // 2 → '两碗', 12 → '十二碗'
initAudio(): void                                   // call inside the first user tap
canSpeak(): boolean
listening(save: Save): boolean                      // save.settings.sound && canSpeak()
say(text: string, save: Save): void                 // no-op when !listening(save); never throws
sfx(name: 'right'|'wrong'|'coin'|'pop'|'win'|'lose', save: Save): void
```

`toneVariants` places the mark by the standard rule: on `a` or `e` if present; on `o` in `ou`; otherwise on the last vowel. `ü` is supported.

- [ ] **Step 1: Write the failing tests**

```ts
test.each([['mā',1],['má',2],['mǎ',3],['mà',4],['ma',5],['nǚ',3],['shuǐ',3]])('toneOf %s', (s, t) => expect(toneOf(s)).toBe(t));
test('toneVariants', () => {
  expect(toneVariants('mǎ')).toEqual(['mā','má','mǎ','mà']);
  expect(toneVariants('hao')).toEqual(['hāo','háo','hǎo','hào']);
  expect(toneVariants('gǒu')).toEqual(['gōu','góu','gǒu','gòu']);
  expect(toneVariants('shuǐ')).toEqual(['shuī','shuí','shuǐ','shuì']);
  expect(toneVariants('nǚ')).toEqual(['nǖ','nǘ','nǚ','nǜ']);
});
test.each([[0,'零'],[2,'二'],[10,'十'],[11,'十一'],[20,'二十'],[35,'三十五'],[100,'一百'],[105,'一百零五'],[110,'一百一十'],[999,'九百九十九']])
  ('numToHanzi %i', (n, h) => expect(numToHanzi(n)).toBe(h));
test('quantity uses 两 only for exactly two', () => {
  expect(quantity(1,'碗')).toBe('一碗'); expect(quantity(2,'碗')).toBe('两碗');
  expect(quantity(12,'杯')).toBe('十二杯'); expect(quantity(20,'个')).toBe('二十个');
});
// audio.test.ts (jsdom)
test('no speechSynthesis means silent, not broken', () => {
  vi.stubGlobal('speechSynthesis', undefined); initAudio();
  expect(canSpeak()).toBe(false); expect(listening(newSave())).toBe(false);
  expect(() => say('你好', newSave())).not.toThrow();
});
test('empty voice list means silent', () => { /* stub getVoices → [] ; canSpeak() false */ });
test('a zh voice is used at rate 0.8', () => { /* stub getVoices → [{lang:'zh-CN'}], spy speak; utterance.lang 'zh-CN', rate 0.8 */ });
test('sound off never speaks', () => { /* settings.sound false → speak not called, listening false */ });
test('speak throwing is swallowed', () => { /* speak throws → say does not throw */ });
```

- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.** `canSpeak` re-reads `getVoices()` on each call and on `voiceschanged` (iOS fills the list late); it accepts any voice whose `lang` starts with `zh`. `say` calls `speechSynthesis.cancel()` first. `sfx` uses one shared `AudioContext` created in `initAudio`.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** — `add tone and number helpers and speech`

### Task 6: App shell — menu, words page, settings

**Files:**
- Create: `src/art/ui.ts` (`export function art(name: UiArt, size?: number): string` returning an SVG string), `src/ui/router.ts`, `src/ui/menu.ts`, `src/ui/wordsPage.ts`, `src/ui/settings.ts`, `src/ui/summary.ts`
- Modify: `src/main.ts`, `src/styles.css`
- Test: `tests/e2e/menu.spec.ts`

**Interfaces:**
- Produces:

```ts
export type ScreenName = 'menu'|'words'|'settings'|'falling'|'stall'|'journey';
export interface App { save: Save; go(screen: ScreenName): void; update(fn: (s: Save) => Save): void; now(): number; rng: Rng }
export type Screen = (root: HTMLElement, app: App) => (() => void) | void;   // returns cleanup
export function registerScreen(name: ScreenName, screen: Screen): void;
export function showSummary(root: HTMLElement, opts: { title: string; lines: string[]; missed: Word[]; onAgain(): void; onMenu(): void }): void;
```

`app.update` applies the function, stores the result in `app.save` and calls `persist`. `main.ts` calls `touchStreak` with the local date on boot and `initAudio()` on the first `pointerdown`. Menu layout follows the sketch in the spec; game cards carry `data-game="falling|stall|journey"`. Until a game is registered its card shows "Coming soon" and is disabled.

- [ ] **Step 1: Write the failing e2e tests**

```ts
test('menu shows three games, streak and word count', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/');
  await expect(page.locator('[data-game]')).toHaveCount(3);
  await expect(page.getByTestId('streak')).toHaveText(/1/);
  await expect(page.getByTestId('word-count')).toHaveText(/0\s*\/\s*\d{3}/);
});
test('settings persist across reload', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/'); await page.getByTestId('open-settings').click();
  await page.getByTestId('sound-toggle').click(); await page.reload();
  await page.getByTestId('open-settings').click();
  await expect(page.getByTestId('sound-toggle')).toHaveAttribute('aria-pressed', 'false');
});
test('reset asks first and clears progress', async ({ page }) => { /* seed save with coins 9 via localStorage; reset → confirm → coins 0 */ });
test('words page lists only open words with a strength', async ({ page }) => { /* count equals open words; rows have data-level */ });
test('tap targets are at least 48px', async ({ page }) => { /* every button boundingBox width and height >= 48 */ });
test('no emoji on any shell screen', async ({ page }) => { /* menu, words, settings: innerText of #app does not match /\p{Extended_Pictographic}/u */ });
```

- [ ] **Step 2: Run** `npm run e2e -- --trace off tests/e2e/menu.spec.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.** Styles: warm paper background `#fff8ee`, ink `#2b2118`, accent `#c8442c`; Chinese text at least 28 px in lists and 56 px as a prompt; `touch-action: manipulation`, `user-select: none`, `overscroll-behavior: none` on `body`; padding from safe-area insets.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** — `add menu, words page and settings`

### Task 7: Falling Characters logic

**Files:**
- Create: `src/games/falling/logic.ts`
- Test: `tests/unit/falling.test.ts`

**Interfaces:**
- Consumes: `Pick`, `Word`, `Rng`, `toneVariants`, `isSingleSyllable`.
- Produces:

```ts
export type Prompt =
  | { kind: 'meaning'; word: Word; via: 'audio' | 'english' }
  | { kind: 'tone'; word: Word }                         // always audio
  | { kind: 'teach'; word: Word };
export interface Drop { id: number; lane: 0|1|2; y: number; label: string; sub?: string; correct: boolean }
  // y: 0 top .. 1 landing line. sub = meaning shown under a taught drop
export type FallEvent = { type: 'right'|'wrong'|'landed'; wordId: string } | { type: 'taught'; wordId: string } | { type: 'over' };
export interface FallState { prompt: Prompt | null; drops: Drop[]; lives: number; score: number; combo: number;
  answered: number; speed: number; reveal: { word: Word; msLeft: number } | null; over: boolean; missed: string[] }
export interface FallDeps { next(): Pick | null; distract(w: Word, n: number): Word[]; rng: Rng; listening: boolean }
export function startRun(deps: FallDeps): FallState;
export function tick(s: FallState, dtMs: number, deps: FallDeps): { state: FallState; events: FallEvent[] };
export function tap(s: FallState, dropId: number, deps: FallDeps): { state: FallState; events: FallEvent[] };
```

Rules: 3 lives. Each prompt spawns one correct drop plus 2 distractor drops in different lanes (fewer if `distract` returns fewer). Base fall time top-to-line is 6000 ms, reduced 3% per answered prompt, floor 2200 ms. Score per right answer `10 × (1 + combo)`, combo +1 on right, reset on wrong or landed. Every third prompt is a tone prompt when `deps.listening` and the picked word `isSingleSyllable`; its drops are the four `toneVariants` spread over lanes with staggered `y`. When `!deps.listening`, there are no tone prompts and every meaning prompt is `via: 'english'`. A `'teach'` or `'check'`-failed pick spawns a single drop at half speed with `sub` set; tapping it or letting it land both emit `taught` and cost nothing. Wrong tap or correct drop landing: −1 life, `reveal` set for 1200 ms during which nothing falls and taps are ignored. `tick` clamps `dtMs` to 100. At 0 lives `over = true` and `over` is emitted once. `next()` returning `null` re-uses already-seen words from this run.

- [ ] **Step 1: Write the failing tests**

```ts
test('a prompt has exactly one correct drop in distinct lanes');
test('tapping the correct drop scores 10, then 20 with a combo', …  expect(scores).toEqual([10, 30]));
test('wrong tap costs a life, resets combo, reveals the answer for 1200ms and reports wrong for the prompt word');
test('correct drop reaching y=1 costs a life and reports landed');
test('taps during reveal are ignored');
test('two taps on the same drop record one result');
test('a 5-minute dt moves drops no further than a 100ms dt', () => { /* tick(s, 300_000) deep-equals tick(s, 100) */ });
test('third prompt is a tone prompt with the four variants when listening and the word is one syllable');
test('silent: no tone prompts and all prompts via english', () => { /* run 12 prompts with listening:false */ });
test('teach pick falls alone at half speed with its meaning and costs nothing when it lands');
test('speed never exceeds the floor', () => { /* after 200 answers, fall time 2200ms */ });
test('game over at zero lives emits over once and lists missed word ids without duplicates');
test('fewer distractors available still produces a valid prompt', () => { /* distract → [] */ });
```

- [ ] **Step 2: Run** `npx vitest run tests/unit/falling.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** — `add falling characters game logic`

### Task 8: Falling Characters view

**Files:**
- Create: `src/games/falling/view.ts`
- Modify: `src/main.ts` (register screen)
- Test: `tests/e2e/falling.spec.ts`

**Interfaces:**
- Consumes: Task 7 logic, `App`, `pickWords`, `distractors`, `record`, `markTaught`, `say`, `sfx`, `listening`, `showSummary`.
- Produces: `fallingScreen: Screen`. Test hook: when the URL has `?test=1`, the screen exposes `window.__falling = { state(): FallState, tapCorrect(): void, tapWrong(): void }`.

Behaviour: canvas for drops (devicePixelRatio aware), DOM for the prompt bar, lives, score and pause button. `requestAnimationFrame` loop; pauses on `visibilitychange` hidden and shows "Tap to continue". Events map to: `right` → `record(…, true)`; `wrong`/`landed` → `record(…, false)`; `taught` → `markTaught`. Audio prompts speak on spawn and on tapping the speaker. Pinyin shown under drops per `settings.pinyin` (`always`; `mistake` only in the reveal; `never`), and never on tone prompts. On `over`: update `fallingBest`, show summary with score, best and missed words (hanzi, pinyin, English, tap to hear).

- [ ] **Step 1: Write the failing e2e tests**

```ts
test('play a run to game over and see the summary', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/?test=1'); await page.locator('[data-game=falling]').click();
  await page.evaluate(() => (window as any).__falling.tapCorrect());
  await expect(page.getByTestId('score')).toHaveText('10');
  for (let i = 0; i < 3; i++) { await page.evaluate(() => (window as any).__falling.tapWrong()); await page.waitForTimeout(1300); }
  await expect(page.getByTestId('summary')).toBeVisible();
  await page.getByTestId('summary-menu').click();
  await expect(page.locator('[data-game=falling]')).toContainText('10');
});
test('progress from a run is saved', async ({ page }) => { /* after one tapCorrect, reload; word-count shows 1 */ });
test('hiding the page pauses the run', async ({ page }) => { /* dispatch visibilitychange hidden; wait 2s; lives unchanged; overlay visible */ });
```

- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all** `npm test && npm run e2e -- --trace off` — Expected: PASS.
- [ ] **Step 5: Commit and push** — `add falling characters game`

---

## Phase 2 — Noodle Stall

### Task 9: Orders

**Files:**
- Create: `src/games/stall/orders.ts`
- Test: `tests/unit/orders.test.ts`

**Interfaces:**
- Consumes: `Word`, `Rng`, `quantity`, `numToHanzi`.
- Produces:

```ts
export type CustomerKind = 'plain'|'paying'|'greeting'|'negated'|'family'|'timed';
export interface Line { wordId: string; qty: number }
export interface Order {
  kind: CustomerKind;
  lines: Line[];                 // what must be on the tray
  text: string;                  // what the customer says, hanzi
  pinyin: string;                // same sentence in pinyin
  wordIds: string[];             // every vocabulary word the order exercises (items, measures, 不, 要, family, …)
  total: number;                 // 块
  paid?: number;                 // paying: note handed over (10, 20, 50 or 100, > total)
  reply?: { options: string[]; answer: string };   // greeting: reply choices in hanzi
  readyAt?: number;              // timed: hour 1..12
}
export function kindsForDay(day: number): CustomerKind[];
export function makeOrder(day: number, menu: Word[], rng: Rng, kind?: CustomerKind): Order;
export function trayMatches(order: Order, tray: Line[]): boolean;
export function changeDue(order: Order): number;        // paid - total
export function changeChoices(order: Order, rng: Rng): number[];   // 4 distinct amounts incl. the answer
```

Customer kinds unlock by day: day 1 plain; day 3 adds paying; day 5 greeting; day 7 negated; day 9 family; day 11 timed. Lines per order: 1 on days 1–2, up to 2 on days 3–6, up to 3 after; quantity 1–3 on days 1–4, 1–5 after. Sentence forms (exact):
- plain: lines joined by `，` each as `quantity(qty, measure) + hanzi` → `两碗面，一杯茶`
- negated: `我要` + wanted lines + `，不要` + one other menu item's hanzi; the unwanted item is not in `lines`
- family: `爸爸要…，妈妈要…` (also 哥哥, 姐姐, 弟弟, 妹妹), one line per person; `lines` is the merged total
- timed: `numToHanzi(hour) + '点来，'` + plain form
- greeting: text `你好！` / `谢谢！` / `再见！`, answers `你好` / `不客气` / `再见`, three options; `lines` empty
- paying: plain order plus `paid`

- [ ] **Step 1: Write the failing tests**

```ts
test('kinds unlock on days 1,3,5,7,9,11', () => { expect(kindsForDay(1)).toEqual(['plain']); expect(kindsForDay(4)).toEqual(['plain','paying']); expect(kindsForDay(11).length).toBe(6); });
test('plain order text', () => { /* menu [面 碗 8块, 茶 杯 3块], forced rng → text '两碗面，一杯茶', total 19 */ });
test('day 1 orders have one line with qty 1-3', () => { /* 200 seeds */ });
test('lines never repeat an item');
test('trayMatches ignores order of lines, rejects extra, missing or wrong qty', …);
test('negated order names an item that is not in lines and contains 不要');
test('family order merges lines across speakers', () => { /* 爸爸要一碗面，妈妈要一碗面 → lines [{mian,2}] */ });
test('paying: paid is a note above the total and changeChoices has 4 distinct values including changeDue');
test('greeting has three options including the answer and empty lines');
test('timed order starts with the hour and 点来');
test('wordIds covers items, measure words and structure words', …);
test('a one-item menu still produces a valid order for every kind', …);
```

- [ ] **Step 2: Run** `npx vitest run tests/unit/orders.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.** When the menu is too small for a kind (negated needs 2 items), fall back to `'plain'`.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** — `add stall order generation and checking`

### Task 10: Stall day and shop

**Files:**
- Create: `src/games/stall/day.ts`, `src/games/stall/shop.ts`
- Test: `tests/unit/stallDay.test.ts`, `tests/unit/shop.test.ts`

**Interfaces:**
- Consumes: Task 9, `Save`, `Word`, `Rng`.
- Produces:

```ts
export interface DayConfig { day: number; menu: Word[]; patienceMs: number; traySize: number; rush: boolean }
export function configFor(save: Save, rush: boolean): DayConfig;
export type DayEvent = { type: 'served'; wordIds: string[]; firstTry: boolean; pay: number }
  | { type: 'retry'; wordIds: string[] } | { type: 'left'; wordIds: string[] }
  | { type: 'dayOver'; earned: number; served: number; lost: number };
export interface DayState { order: Order | null; phase: 'order'|'change'|'reply'|'wait'|'gap'|'over';
  patienceLeft: number; attempt: 1|2; tray: Line[]; clockHour: number | null;
  customersLeft: number; served: number; lost: number; earned: number; showPinyin: boolean }
export function startDay(cfg: DayConfig, rng: Rng): DayState;
export function tickDay(s: DayState, dtMs: number, cfg: DayConfig, rng: Rng): { state: DayState; events: DayEvent[] };
export function addToTray(s: DayState, wordId: string, cfg: DayConfig): DayState;
export function removeFromTray(s: DayState, wordId: string): DayState;
export function serve(s: DayState, cfg: DayConfig, rng: Rng): { state: DayState; events: DayEvent[] };
export function giveChange(s: DayState, amount: number, …): { state; events };
export function reply(s: DayState, option: string, …): { state; events };
export function setClock(s: DayState, hour: number): DayState;           // timed orders
// shop.ts
export interface ShopItem { id: string; kind: 'word'|'patience'|'tray'; wordId?: string; cost: number; label: string }
export function shopItems(save: Save): ShopItem[];
export function buy(save: Save, itemId: string): Save;                  // unchanged save if it cannot be afforded
```

Rules: customers per day `min(10, 5 + day)`; rush is endless. Base patience 20 000 ms (rush 9000 ms) + 3000 ms per patience upgrade (max 3). Tray size 6 + 2 per tray upgrade (max 2); `addToTray` beyond the size is a no-op. Correct first try: pay `total` + tip `round(total × 0.5 × patienceLeft/patienceMs)`. Wrong: event `retry`, `attempt = 2`, `showPinyin = true`, patience refilled to half. Correct second try: pay `floor(total / 2)`, no tip. Wrong second try or patience 0: `left`, `lost + 1`. `paying` orders go to phase `change` after a correct tray; wrong change counts as a wrong attempt. `timed` orders: after a correct tray the phase is `wait`; the player sets the clock to `readyAt` and serves. 3 lost → `dayOver` (coins kept). 400 ms `gap` between customers. `tickDay` clamps `dtMs` to 100. `serve` in any phase but `order`/`wait` is a no-op. Shop: word items are open-or-next-set stall words not on the menu, cost `10 + 5 × menu.length`; patience upgrade 40, 80, 120; tray upgrade 60, 120. `buy` of a word adds it to `stall.menu` and calls `openWord`. The first customer after a purchase orders exactly one of the new item (the taught introduction).

- [ ] **Step 1: Write the failing tests**

```ts
test('customers per day', () => { expect(startDay(cfg(1), rng).customersLeft).toBe(6); expect(startDay(cfg(9), rng).customersLeft).toBe(10); });
test('right first time pays total plus tip scaled by patience', () => { /* total 19, half patience left → pay 19 + round(4.75) = 24 */ });
test('wrong then right pays half with no tip and shows pinyin');
test('wrong twice loses the customer; three lost ends the day and keeps earnings');
test('patience running out loses the customer');
test('serve twice in the same frame records one result');
test('a 5-minute tick costs no more patience than 100ms');
test('tray cannot exceed its size; upgrades add two');
test('paying customer: correct tray then correct change pays; wrong change is a wrong attempt');
test('timed customer must have the clock at readyAt');
test('greeting customer is answered with reply and pays a 2 coin tip');
test('shop: buying a word deducts coins, adds it to the menu and opens it');
test('shop: cannot buy without enough coins; upgrade prices rise 40, 80, 120 then disappear');
test('first customer after a purchase orders one of the new item');
```

- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** — `add stall day rules and shop`

### Task 11: Stall view

**Files:**
- Create: `src/games/stall/view.ts`, `src/art/food.ts` (`export function foodArt(key: string, size?: number): string`, `export const FOOD_KEYS: string[]`, `export function customerArt(seed: number, mood: 'calm'|'worried'|'happy'|'gone'): string` — at least 6 distinct customers built from mixed parts)
- Test (unit): `tests/unit/foodArt.test.ts` — every `WORDS[].stall.icon` is in `FOOD_KEYS`; every key returns a string starting with `<svg`
- Modify: `src/main.ts`
- Test: `tests/e2e/stall.spec.ts`

**Interfaces:**
- Consumes: Tasks 9–10, `App`, `record`, `markTaught`, `say`, `sfx`, `showSummary`.
- Produces: `stallScreen: Screen`. Test hook with `?test=1`: `window.__stall = { order(): Order | null, state(): DayState }`.

Behaviour: DOM layout per the spec sketch — customer with speech bubble (tap to hear again), patience bar, tray, menu grid, serve button, coins and hearts. Order is spoken on arrival; with sound off it is only written. Menu buttons show icon + hanzi until the word's level ≥ 3, then hanzi only. Events: `served` first try → `record(true)` for every id in `wordIds`; `retry` and `left` → `record(false)` for item words in the order. Change phase: four coin buttons from `changeChoices`. Timed: a clock with − / + buttons. End of day: `coins += earned`, `stall.day += 1`, summary, then the shop screen, then menu. Rush hour is a second button on the stall start screen, unlocked from day 3; it updates `rushBest` and does not advance the day.

- [ ] **Step 1: Write the failing e2e tests**

```ts
test('serve a correct order and get paid', async ({ page }) => {
  await page.goto('/Offline-Basic-Chinese/?test=1'); await page.locator('[data-game=stall]').click(); await page.getByTestId('start-day').click();
  const order = await page.evaluate(() => (window as any).__stall.order());
  for (const l of order.lines) for (let i = 0; i < l.qty; i++) await page.locator(`[data-menu="${l.wordId}"]`).click();
  await page.getByTestId('serve').click();
  await expect(page.getByTestId('coins')).not.toHaveText('0');
});
test('a wrong tray shows pinyin and allows one more try');
test('finishing a day opens the shop and the day number goes up after reload');
test('buying a menu item makes it appear on the next day');
test('no emoji on the stall or shop screens');
```

- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all tests** — Expected: PASS.
- [ ] **Step 5: Commit and push** — `add noodle stall game`

---

## Phase 3 — Journey

### Task 12: Journey logic

**Files:**
- Create: `src/games/journey/stages.ts`, `src/games/journey/encounters.ts`
- Test: `tests/unit/journey.test.ts`

**Interfaces:**
- Consumes: `Word`, `Pick`, `Rng`, `toneVariants`, `isSingleSyllable`.
- Produces:

```ts
export interface StageDef { n: number; name: string; set: number; scene: string }   // 12 stages, stage n uses set n
export const STAGES: StageDef[];
export type Encounter =
  | { type: 'gift'; word: Word }                                              // taught introduction
  | { type: 'signpost'; goal: Word; signs: Word[] }                          // English goal, hanzi signs
  | { type: 'eavesdrop'; word: Word; options: Word[]; silent: boolean }      // silent → hanzi shown instead of spoken
  | { type: 'toneBridge'; steps: { word: Word; planks: string[]; answer: number }[] }   // 3 steps
  | { type: 'swap'; want: Word; pack: Word[] }                               // hanzi request, icon/English pack
  | { type: 'gate'; rounds: Encounter[]; msPerRound: number };               // 6 rounds, 8000 ms each
export interface JourneyDeps { picks(n: number): Pick[]; distract(w: Word, n: number): Word[]; rng: Rng; listening: boolean }
export function buildStage(stage: StageDef, deps: JourneyDeps): Encounter[];   // gifts, 5 encounters, gate last
export interface StageRun { index: number; hearts: number; results: { wordId: string; correct: boolean }[]; done: 'no'|'passed'|'failed' }
export function startStage(): StageRun;                                       // hearts 3
export function answer(run: StageRun, enc: Encounter, choice: string | number, step?: number): { run: StageRun; correct: boolean; advance: boolean };
export function timeout(run: StageRun, enc: Encounter): { run: StageRun; advance: boolean };
export function stars(run: StageRun): 0|1|2|3;                                // hearts left when passed, else 0
export function applyResult(save: Save, stage: number, run: StageRun): Save;
```

Rules: `buildStage` puts a `gift` before the first encounter for each pick whose mode is `'teach'`. The 5 encounters use each of signpost, eavesdrop, swap at least once; a toneBridge appears once when `deps.listening` and at least 3 single-syllable words are available, otherwise it is replaced by a signpost. When `!deps.listening`, eavesdrop has `silent: true` and the gate contains no toneBridge. Choices per encounter: 3 (fewer if `distract` returns fewer, minimum 2 — if only 1 is possible, pull from all words). Wrong answer: −1 heart, the encounter advances after revealing the answer. Hearts 0 → `done = 'failed'`. `applyResult` on pass: `stars[stage-1] = max(old, new)`; if `stage === save.journey.stage` and `stage < 12`, `journey.stage += 1` and `openSet(stage + 1)`. On fail the save is unchanged. Gate rounds time out via `timeout` (counts as wrong).

- [ ] **Step 1: Write the failing tests**

```ts
test('twelve stages mapped to sets 1-12');
test('a stage is gifts, then five encounters, then a gate with six rounds');
test('each of signpost, eavesdrop and swap appears; one toneBridge when listening');
test('silent stage has no toneBridge anywhere and eavesdrop is marked silent');
test('every choice list contains the answer exactly once and no duplicate meanings');
test('teach picks get a gift before first use; gifts cannot be failed');
test('wrong answer costs a heart and advances; three wrong fails the stage');
test('toneBridge needs all three steps; a wrong step costs a heart and moves on');
test('gate timeout counts as wrong');
test('stars equal hearts left');
test('passing the current stage unlocks the next stage and its set; replaying an old stage only improves stars');
test('failing changes nothing in the save');
test('stage 12 pass does not unlock a stage 13');
test('with a single available distractor the encounter still has at least two choices');
```

- [ ] **Step 2: Run** `npx vitest run tests/unit/journey.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** — `add journey stages and encounters`

### Task 13: Journey view

**Files:**
- Create: `src/games/journey/view.ts`, `src/art/journey.ts` (one backdrop per stage scene, signpost, plank, villager and traveller figures, map node)
- Modify: `src/main.ts`
- Test: `tests/e2e/journey.spec.ts`

**Interfaces:**
- Consumes: Task 12, `App`, `pickWords` (filter: word set ≤ stage set, weighted to the stage's own set), `distractors`, `record`, `markTaught`, `say`, `sfx`, `showSummary`.
- Produces: `journeyScreen: Screen`. Test hook with `?test=1`: `window.__journey = { encounter(): Encounter, correctChoice(): string | number }`.

Behaviour: map screen — a vertical path of 12 nodes with stage name, stars and a lock on unopened stages; tapping an open node starts it. Each encounter type has its own layout: signpost (road fork, sign buttons), eavesdrop (two figures, speaker button, picture/meaning cards), tone bridge (four planks per step), swap (traveller bubble in hanzi, pack grid of icon or English cards), gift (villager hands over the item, "Got it" button, word spoken), gate (countdown bar). Results recorded per answer through `record`; gifts through `markTaught`. End of stage: `applyResult`, summary with stars and missed words, back to the map.

- [ ] **Step 1: Write the failing e2e tests**

```ts
test('stage 1 is open and stage 2 locked on a fresh save');
test('clearing stage 1 with the hook unlocks stage 2 and shows three stars', async ({ page }) => { /* loop: read correctChoice(), tap [data-choice=…] until summary */ });
test('three wrong answers fail the stage and leave stage 2 locked');
test('with sound off no tone bridge is shown across a whole stage');
test('no emoji on the map or in any encounter');
```

- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run all tests** — Expected: PASS.
- [ ] **Step 5: Commit and push** — `add journey game`

---

## Phase 4 — Ship

### Task 14: Offline proof, README, release

**Files:**
- Modify: `tests/e2e/offline.spec.ts`
- Create: `README.md`

- [ ] **Step 1: Extend the offline test**

```ts
test('all three games start with the network off and make no requests', async ({ page, context }) => {
  await page.goto('/Offline-Basic-Chinese/?test=1'); await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true); await page.reload();
  const failed: string[] = []; page.on('requestfailed', r => failed.push(r.url()));
  for (const g of ['falling', 'stall', 'journey']) {
    await page.locator(`[data-game=${g}]`).click();
    await expect(page.getByTestId(`${g}-screen`)).toBeVisible();
    await page.getByTestId('back-to-menu').click();
  }
  expect(failed).toEqual([]);
});
test('progress survives closing and reopening', async ({ browser }) => { /* play one falling answer, close page, new page in same context, word-count 1 */ });
```

- [ ] **Step 2: Run** `npm run e2e -- --trace off` — Expected: PASS (fix any asset missing from the precache).
- [ ] **Step 3: Write `README.md`**: what it is; install on iPhone (open the address in Safari → Share → Add to Home Screen → open once online); how to check the Chinese voice (Settings → Accessibility → Spoken Content → Voices → Chinese) if the app says it has no voice; `npm run dev / test / e2e`.
- [ ] **Step 4: Take screenshots** of the menu and each game at iPhone size (`deviceScaleFactor: 2`) into the scratchpad and review them for overflow, clipped characters, tap-target size, and that the art reads as one consistent style with no emoji. Fix what is found.
- [ ] **Step 5: Commit and push.**
- [ ] **Step 6: Hand to the owner** (needs their GitHub account; cannot be done from the build environment): make the repository public; Settings → Pages → Source: GitHub Actions; merge the branch to `main`; open `https://thecrayonlord.github.io/Offline-Basic-Chinese/` on the iPhone and add to Home Screen; turn on airplane mode and confirm all three games open and the Chinese voice speaks.
