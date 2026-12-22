# Numbers Game Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A fourth menu game, 数字 Numbers, that drills hearing, reading and choosing Chinese numbers, prices and clock times across six levels.

**Architecture:** Pure logic in `src/games/numbers/logic.ts` (readings, question generation, round state; rng injected, no DOM, no `Date.now`, no `Math.random`) and a thin view in `src/games/numbers/view.ts`, following the existing games. Progress lives in a new `save.numbers` field.

**Tech Stack:** TypeScript, Vite, Vitest, Playwright (pre-installed Chromium; run with `--trace off`; never `playwright install`).

**Spec:** `docs/superpowers/specs/2026-12-22-numbers-game-design.md`

## Global Constraints

- No emoji anywhere; art is inline SVG in the existing paper-cut style. Palette: paper #fff8ee, ink #2b2118, red #c8442c, mustard #e0a526, jade #3f8f7b, dusk blue #35507a.
- Works offline; no new dependencies; no network requests.
- Does not touch word levels (`save.words`) or the word scheduler.
- Pinyin shown follows `save.settings.pinyin` except in the wrong-answer panel, which always shows it.
- Speech and effects only through `src/core/audio.ts` (`say`, `sfx`, `listening`).
- Base path is `/Offline-Basic-Chinese/` in e2e tests.
- Commit messages end with the two attribution lines used by the last commit on `main` (`git log -1`), and name no model other than in those lines.
- Before finishing a task: `npm run build`, `npm test`, `npm run e2e -- --trace off` all pass.

## Review Focus

1. Readings with internal zeros (1,005; 10,050; 100,500; 110; 1,010) must follow the 零 and 一十 rules exactly.
2. Two choices in a pick question must never be equally correct (no pair that differs only by 二/两, no duplicate values).
3. Typed answers with harmless variations ("3.50", "03:30", leading zeros) count as right; an empty answer cannot be submitted.
4. A save from before this feature (no `numbers` field) or with a broken one loads with level 1 open.
5. Leaving the screen mid-question stops the timer and any pending speech callbacks.

---

### Task 1: Number logic

**Files:**
- Create: `src/games/numbers/logic.ts`
- Modify: `src/core/types.ts`, `src/core/progress.ts` (`newSave`), `src/core/store.ts` (repair)
- Test: `tests/unit/numbers.test.ts`, `tests/unit/store.test.ts`

**Interfaces — Produces:**

```ts
// types.ts: Save gains
numbers: { level: number; best: number[] }   // level = highest open, 1..6; best[i] = best first-try score (0..10) for level i+1
// newSave(): { level: 1, best: [0,0,0,0,0,0] }
// load(): level clamped to an integer 1..6 (else 1); best repaired to six integers 0..10

// logic.ts
export type Level = 1|2|3|4|5|6;
export type Value =
  | { type: 'int'; n: number }                 // 0..999,999
  | { type: 'price'; jiao: number }            // tenths of a 块, 1..995
  | { type: 'time'; h: number; m: number };    // h 1..12, m 0..55 in steps of 5
export interface Reading { hanzi: string; pinyin: string }
export function readInt(n: number): Reading;
export function readValue(v: Value): Reading;
export function digitsOf(v: Value): string;             // '305', '3.5', '3:30', '12:05'
export function matches(v: Value, typed: string): boolean;
export type Kind = 'listen' | 'read' | 'pick';
export interface Question { kind: Kind; value: Value; reading: Reading; digits: string; choices?: Reading[]; answerIndex?: number }
export function makeQuestion(level: Level, rng: Rng, canListen: boolean, avoid?: Value[]): Question;
export function nearMisses(v: Value, level: Level, rng: Rng): Value[];   // 3 distinct values, none equal to v
export const ROUND_SIZE = 10; export const PASS_MARK = 8;
export function timeLimitMs(level: Level): number;      // 12000 for 1–2, 15000 for 3–4, 20000 for 5–6
export interface Round { level: Level; queue: Question[]; current: Question | null; asked: number; firstTry: number; missed: Question[]; done: boolean }
export function startRound(level: Level, rng: Rng, canListen: boolean): Round;
export function answerRound(r: Round, correct: boolean): Round;   // a miss re-queues that question once, at the end
export function applyRound(save: Save, r: Round): Save;           // updates best; opens level+1 when firstTry >= PASS_MARK
```

`Rng` is the existing type from `src/core/picker.ts`.

**Reading rules (decided here):**
- Digits 零一二三四五六七八九; units 十 百 千 万.
- 10–19 at the start of a number: 十, 十一 … 十九. Inside a larger number: 一十 (110 = 一百一十, 1,010 = 一千零一十, 100,010 = 十万零一十).
- One 零 for any run of skipped places inside a group or across the 万 boundary when the thousands place of the lower group is empty: 305 = 三百零五, 1,005 = 一千零五, 10,050 = 一万零五十, 100,500 = 十万零五百. No trailing 零.
- 2 is 二 in the ones, tens and hundreds places (二, 二十, 二百) and 两 before 千 and 万 when it is the leading digit of that group's count: 2,000 = 两千, 20,000 = 两万, 22,222 = 两万两千二百二十二, 120,000 = 十二万.
- Above 万: read the count of 万 (1..99) with the same rules, then 万, then the rest.
- Prices: whole 块 `N块` with 两 for exactly 2 (两块, 十二块); with tenths `N块M` (三块五, 两块二, 十块零 is never produced); under one 块 `M毛` (五毛, 两毛).
- Times: `H点` (两点 for 2, 十二点), `H点半` for :30, otherwise `H点M分` with 零 before a single digit (三点零五分, 三点十五分, 三点四十分).
- Pinyin: citation tones, syllables separated by spaces: líng yī èr sān sì wǔ liù qī bā jiǔ, liǎng, shí bǎi qiān wàn, kuài máo diǎn bàn fēn.

**Levels:** 1: int 0–10. 2: int 11–99. 3: int 100–999, at least 3 of every 10 with an internal or trailing zero. 4: int 1,000–9,999, same zero share. 5: int 10,000–999,999, values rounded to at most 3 significant digits half the time. 6: half prices, half times.

**Question kinds:** chosen evenly among the three; `listen` becomes `read` when `canListen` is false. `listen` and `read` are answered by typing digits; `pick` shows `digits` and four `Reading` choices (the answer plus `nearMisses`, shuffled).

**Near misses:** swapped adjacent digits, a place shifted (40 ↔ 14, 305 ↔ 350 ↔ 3,005), one digit ±1, 4 ↔ 10 confusion (四 / 十); for prices 块/毛 shifted (3.5 ↔ 35 ↔ 5.3); for times hour and minute swapped or :05 ↔ :50. All inside the level's value type, all distinct by `digitsOf`.

- [ ] **Step 1: Write failing tests** in `tests/unit/numbers.test.ts`:
  - `readInt` table: 0 零, 2 二, 10 十, 11 十一, 20 二十, 99 九十九, 100 一百, 101 一百零一, 110 一百一十, 200 二百, 305 三百零五, 1000 一千, 1005 一千零五, 1010 一千零一十, 2000 两千, 2222 两千二百二十二, 10000 一万, 10050 一万零五十, 20000 两万, 22222 两万两千二百二十二, 100000 十万, 100500 十万零五百, 120000 十二万, 999999 九十九万九千九百九十九; pinyin for 305 is `sān bǎi líng wǔ`, for 2000 `liǎng qiān`.
  - `readValue`: price 35 → 三块五, 20 → 两块, 22 → 两块二, 120 → 十二块, 5 → 五毛, 2 → 两毛; time 3:00 三点, 2:00 两点, 3:30 三点半, 3:05 三点零五分, 12:15 十二点十五分.
  - `digitsOf`/`matches`: 305 ↔ '305', '0305' matches; price 35 ↔ '3.5', '3.50' matches, '35' does not; time ↔ '3:30', '03:30' matches; '' never matches.
  - `makeQuestion` over 300 seeded draws per level: value in the level's range; pick questions have 4 choices with distinct hanzi and `choices[answerIndex]` equal to the reading; no `listen` when `canListen` is false.
  - `startRound`/`answerRound`: 10 right → done, firstTry 10; one miss → that question asked again last, firstTry 9, 11 asked; a second miss on the repeat is not queued again.
  - `applyRound`: firstTry 8 at level 1 opens level 2 and sets best[0] = 8; 7 does not open; level 6 never opens a 7th; best never goes down.
  - `tests/unit/store.test.ts`: a stored save without `numbers` loads with `{ level: 1, best: [0,0,0,0,0,0] }`; `level: 99` and `best: [50, -1]` are repaired.
- [ ] **Step 2: Run `npm test`** — the new tests fail.
- [ ] **Step 3: Implement** the interfaces above.
- [ ] **Step 4: Run `npm run build && npm test`** — all pass.
- [ ] **Step 5: Commit.**

### Task 2: Numbers screen, menu entry, tests in the browser

**Files:**
- Create: `src/games/numbers/view.ts`, `tests/e2e/numbers.spec.ts`
- Modify: `src/ui/router.ts` (`ScreenName` gains `'numbers'`), `src/main.ts` (register), `src/ui/menu.ts` (fourth card), `src/art/ui.ts` (`cardNumbers` card art: a paper-cut cash till or abacus), `src/styles.css`, `README.md` (one line in the games list)

**Interfaces — Consumes:** everything in Task 1's Produces block; `App`, `Screen`, `topBar`, `h`, `svg`, `showSummary`, `say`, `sfx`, `listening`.

**Screens (test ids in parentheses):**
- Menu card `data-game="numbers"`, 数字 / Numbers, status `Level N of 6`.
- Level list (`numbers-screen`): six rows (`numbers-level-1`…`6`) with name, range and best score `n / 10`; locked rows are disabled and say "Get 8 of 10 on level N-1".
- Question (`numbers-question`): progress `3 / 10`, a timer bar, the prompt (`numbers-prompt`):
  - listen: a large "hear again" button (`numbers-hear`); the number is spoken on arrival and on tap;
  - read: the characters, pinyin under them only when the pinyin setting is `always`;
  - pick: the digits, and four choice buttons (`numbers-choice-0`…`3`) showing characters.
  - Typing kinds show the typed text (`numbers-typed`) and a keypad (`numbers-key-0`…`9`, `numbers-key-del`, `numbers-key-ok`; on level 6 also `numbers-key-dot` and `numbers-key-colon`). OK is disabled while empty.
  - The question element carries `data-digits` and `data-kind` so tests can answer.
- Feedback: right → `sfx('right')`, next question after 600 ms. Wrong or timed out → `sfx('wrong')`, a panel (`numbers-feedback`) with the digits, characters and pinyin, the number spoken, and a Next button (`numbers-next`).
- End: `showSummary` with title "Level N passed" or "Level N: n / 10", a line with the best score, "Next level opened" when it did, Play again and Menu. `missed` is empty (these are not words); list missed numbers as lines instead.
- Cleanup returned from the screen clears timers.

- [ ] **Step 1: Write failing e2e tests** in `tests/e2e/numbers.spec.ts` (copy the page setup the other specs use):
  - the menu shows the Numbers card and it opens the level list with level 1 open and level 2 locked;
  - answering all ten of level 1 correctly (read `data-digits`, type on the keypad or click the matching choice via `data-kind`) shows the summary, and the level list then has level 2 open and best `10 / 10`, still there after reload;
  - a wrong answer shows the feedback panel with the right characters, and the round then has 11 questions;
  - on level 6 the keypad has the dot and colon keys;
  - with sound switched off in Settings no question has `data-kind="listen"` across a full round.
- [ ] **Step 2: Run them** — they fail.
- [ ] **Step 3: Build the screen, art, styles and menu entry.** Take screenshots at iPhone 14 size of the level list, each question kind and the feedback panel, look at them, and fix what looks wrong.
- [ ] **Step 4: Run `npm run build && npm test && npm run e2e -- --trace off`** — all pass.
- [ ] **Step 5: Commit.**
