import { isSingleSyllable, toneOf, toneVariants } from '../../core/hanzi';
import type { Pick, Rng } from '../../core/picker';
import { shuffle } from '../../core/rng';
import type { Word } from '../../core/types';

export type Prompt =
  | { kind: 'meaning'; word: Word; via: 'audio' | 'english' }
  | { kind: 'tone'; word: Word }
  | { kind: 'teach'; word: Word };

/** y: 0 top .. 1 landing line. Staggered tone drops start above the top (y < 0) and are not yet visible. */
export interface Drop { id: number; lane: 0 | 1 | 2; y: number; label: string; sub?: string; correct: boolean }

export type FallEvent =
  | { type: 'right' | 'wrong' | 'landed'; wordId: string }
  | { type: 'taught'; wordId: string }
  | { type: 'over' };

export interface FallState {
  prompt: Prompt | null;
  drops: Drop[];
  lives: number;
  score: number;
  combo: number;
  /** Meaning/tone prompts resolved (right, wrong or landed); drives the speed-up. */
  answered: number;
  /** Milliseconds a normal drop takes to fall from the top to the landing line. */
  speed: number;
  reveal: { word: Word; msLeft: number } | null;
  over: boolean;
  missed: string[];
  /** Internal bookkeeping. */
  nextDropId: number;
  /** Meaning/tone prompts spawned so far (teach drops are not counted). */
  spawned: number;
  /** Words shown so far this run, for re-use when `next()` runs dry. */
  seen: Word[];
}

export interface FallDeps {
  next(): Pick | null;
  distract(w: Word, n: number): Word[];
  rng: Rng;
  listening: boolean;
}

export const LIVES = 3;
export const BASE_FALL_MS = 6000;
export const FLOOR_FALL_MS = 2200;
export const SPEEDUP = 0.03;
export const REVEAL_MS = 1200;
export const MAX_DT_MS = 100;
export const TONE_STAGGER = 0.2;

const fallTime = (answered: number) => Math.max(FLOOR_FALL_MS, BASE_FALL_MS * (1 - SPEEDUP) ** answered);

export function startRun(_deps: FallDeps): FallState {
  return {
    prompt: null, drops: [], lives: LIVES, score: 0, combo: 0, answered: 0, speed: BASE_FALL_MS,
    reveal: null, over: false, missed: [], nextDropId: 1, spawned: 0, seen: [],
  };
}

/** Teach drops fall at half speed, so they take twice as long. */
const dropFallMs = (s: FallState) => (s.prompt?.kind === 'teach' ? s.speed * 2 : s.speed);

function spawn(s: FallState, deps: FallDeps): FallState {
  let pick = deps.next();
  if (!pick) {
    if (!s.seen.length) return s;
    pick = { word: s.seen[Math.floor(deps.rng() * s.seen.length)], mode: 'normal' };
  }
  const { word, mode } = pick;
  const seen = s.seen.some(w => w.id === word.id) ? s.seen : [...s.seen, word];
  let id = s.nextDropId;
  const lanes = shuffle<0 | 1 | 2>([0, 1, 2], deps.rng);

  if (mode === 'teach') {
    const drops: Drop[] = [{ id: id++, lane: lanes[0], y: 0, label: word.hanzi, sub: word.english, correct: true }];
    return { ...s, prompt: { kind: 'teach', word }, drops, nextDropId: id, seen };
  }

  const count = s.spawned + 1;
  const spawned = count;
  if (count % 3 === 0 && deps.listening && isSingleSyllable(word)) {
    const variants = toneVariants(word.pinyin);
    const right = toneOf(word.pinyin) - 1;
    const order = shuffle([0, 1, 2, 3], deps.rng);
    const drops: Drop[] = order.map((v, k) => ({
      id: id++, lane: lanes[k % 3], y: -TONE_STAGGER * k, label: variants[v], correct: v === right,
    }));
    return { ...s, prompt: { kind: 'tone', word }, drops, nextDropId: id, seen, spawned };
  }

  const via = deps.listening && deps.rng() < 0.5 ? 'audio' : 'english';
  const others: Word[] = [];
  for (const w of deps.distract(word, 2)) {
    if (others.length < 2 && w.id !== word.id && w.hanzi !== word.hanzi && !others.some(o => o.hanzi === w.hanzi)) others.push(w);
  }
  const labelled = shuffle([{ label: word.hanzi, correct: true }, ...others.map(w => ({ label: w.hanzi, correct: false }))], deps.rng);
  const drops: Drop[] = labelled.map((d, k) => ({ id: id++, lane: lanes[k], y: 0, ...d }));
  return { ...s, prompt: { kind: 'meaning', word, via }, drops, nextDropId: id, seen, spawned };
}

/** The prompt is finished: clear the board, the next prompt spawns on the following tick. */
function settle(s: FallState, extra: Partial<FallState> = {}): FallState {
  return { ...s, prompt: null, drops: [], ...extra };
}

/** A wrong tap or a landed answer: lose a life, show the answer. */
function fail(s: FallState, word: Word, type: 'wrong' | 'landed'): { state: FallState; events: FallEvent[] } {
  const lives = s.lives - 1;
  const answered = s.answered + 1;
  const events: FallEvent[] = [{ type, wordId: word.id }];
  const over = lives <= 0;
  if (over) events.push({ type: 'over' });
  return {
    state: {
      ...s, lives, answered, speed: fallTime(answered), combo: 0, over,
      reveal: { word, msLeft: REVEAL_MS },
      missed: s.missed.includes(word.id) ? s.missed : [...s.missed, word.id],
    },
    events,
  };
}

export function tick(s: FallState, dtMs: number, deps: FallDeps): { state: FallState; events: FallEvent[] } {
  if (s.over) return { state: s, events: [] };
  const dt = Number.isFinite(dtMs) ? Math.min(Math.max(dtMs, 0), MAX_DT_MS) : 0;

  if (s.reveal) {
    const msLeft = s.reveal.msLeft - dt;
    if (msLeft > 0) return { state: { ...s, reveal: { ...s.reveal, msLeft } }, events: [] };
    return { state: settle(s, { reveal: null }), events: [] };
  }
  if (!s.prompt) return { state: spawn(s, deps), events: [] };

  const dy = dt / dropFallMs(s);
  const moved = s.drops.map(d => ({ ...d, y: d.y + dy }));
  const landed = moved.find(d => d.correct && d.y >= 1);
  const flying = moved.filter(d => d.y < 1);

  if (!landed) return { state: { ...s, drops: flying }, events: [] };
  const word = s.prompt.word;
  if (s.prompt.kind === 'teach') {
    return { state: settle(s), events: [{ type: 'taught', wordId: word.id }] };
  }
  return fail({ ...s, drops: flying }, word, 'landed');
}

export function tap(s: FallState, dropId: number, deps: FallDeps): { state: FallState; events: FallEvent[] } {
  void deps;
  if (s.over || s.reveal || !s.prompt) return { state: s, events: [] };
  const drop = s.drops.find(d => d.id === dropId);
  if (!drop || drop.y < 0) return { state: s, events: [] };
  const word = s.prompt.word;

  if (s.prompt.kind === 'teach') {
    return { state: settle(s), events: [{ type: 'taught', wordId: word.id }] };
  }
  if (!drop.correct) return fail(s, word, 'wrong');

  const answered = s.answered + 1;
  return {
    state: settle(s, {
      score: s.score + 10 * (1 + s.combo), combo: s.combo + 1, answered, speed: fallTime(answered),
    }),
    events: [{ type: 'right', wordId: word.id }],
  };
}
