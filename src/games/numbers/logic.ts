import type { Save } from '../../core/types';
import { shuffle, type Rng } from '../../core/rng';

export type Level = 1 | 2 | 3 | 4 | 5 | 6;
export type Value =
  | { type: 'int'; n: number }                 // 0..999,999
  | { type: 'price'; jiao: number }            // tenths of a 块, 1..995
  | { type: 'time'; h: number; m: number };    // h 1..12, m 0..55 in steps of 5
export interface Reading { hanzi: string; pinyin: string }
export type Kind = 'listen' | 'read' | 'pick';
export interface Question {
  kind: Kind; value: Value; reading: Reading; digits: string;
  choices?: Reading[]; answerIndex?: number;   // pick questions only
}

export const ROUND_SIZE = 10;
export const PASS_MARK = 8;
export const MAX_INT = 999_999;
const MAX_JIAO = 995;

// ---- readings ----

const DIGITS = '零一二三四五六七八九';
const PINYIN: Record<string, string> = {
  零: 'líng', 一: 'yī', 二: 'èr', 三: 'sān', 四: 'sì', 五: 'wǔ', 六: 'liù', 七: 'qī', 八: 'bā', 九: 'jiǔ',
  两: 'liǎng', 十: 'shí', 百: 'bǎi', 千: 'qiān', 万: 'wàn', 块: 'kuài', 毛: 'máo', 点: 'diǎn', 半: 'bàn', 分: 'fēn',
};
const GROUP_UNITS = ['千', '百', '十', ''];

const toReading = (hanzi: string): Reading => ({ hanzi, pinyin: Array.from(hanzi).map(c => PINYIN[c]).join(' ') });

/**
 * Characters for 1..9999. `leading`: this group starts the whole number, so 10–19 are 十… rather than 一十….
 * One 零 stands for any run of empty places between two written digits; 2 is 两 only before 千.
 */
function readGroup(n: number, leading: boolean): string {
  const digits = [Math.floor(n / 1000), Math.floor(n / 100) % 10, Math.floor(n / 10) % 10, n % 10];
  let out = '', gap = false;
  digits.forEach((d, i) => {
    if (d === 0) { gap = out !== ''; return; }
    if (gap) { out += '零'; gap = false; }
    const bareTen = i === 2 && d === 1 && leading && out === '';
    if (!bareTen) out += i === 0 && d === 2 ? '两' : DIGITS[d];
    out += GROUP_UNITS[i];
  });
  return out;
}

function intHanzi(n: number): string {
  if (n === 0) return '零';
  const wan = Math.floor(n / 10000), rest = n % 10000;
  if (wan === 0) return readGroup(rest, true);
  let out = (wan === 2 ? '两' : readGroup(wan, true)) + '万';
  // across the 万 boundary a 零 marks an empty thousands place: 一万零五十, but 十万五千
  if (rest > 0) out += (rest < 1000 ? '零' : '') + readGroup(rest, false);
  return out;
}

export function readInt(n: number): Reading {
  if (!Number.isInteger(n) || n < 0 || n > MAX_INT) throw new RangeError(`readInt: ${n} out of range 0..${MAX_INT}`);
  return toReading(intHanzi(n));
}

/** A count said before 块, 毛 or 点: exactly 2 is 两. */
const counted = (n: number): string => (n === 2 ? '两' : intHanzi(n));

export function readValue(v: Value): Reading {
  switch (v.type) {
    case 'int': return readInt(v.n);
    case 'price': {
      const kuai = Math.floor(v.jiao / 10), mao = v.jiao % 10;
      if (kuai === 0) return toReading(counted(mao) + '毛');
      return toReading(counted(kuai) + '块' + (mao ? DIGITS[mao] : ''));
    }
    case 'time': {
      const hour = counted(v.h) + '点';
      if (v.m === 0) return toReading(hour);
      if (v.m === 30) return toReading(hour + '半');
      return toReading(hour + (v.m < 10 ? '零' : '') + intHanzi(v.m) + '分');
    }
  }
}

/** The value as it is shown and typed: '305', '3.5', '2' (a whole price), '0.5', '3:30', '12:05'. */
export function digitsOf(v: Value): string {
  switch (v.type) {
    case 'int': return String(v.n);
    case 'price': {
      const kuai = Math.floor(v.jiao / 10), mao = v.jiao % 10;
      return mao ? `${kuai}.${mao}` : String(kuai);
    }
    case 'time': return `${v.h}:${String(v.m).padStart(2, '0')}`;
  }
}

/**
 * Whether typed digits mean this value. Leading zeros and trailing decimal zeros are harmless ('0305', '3.50',
 * '03:30'); minutes need both digits, because '3:5' could be 3:05 or 3:50; a time on the hour may be typed as the
 * bare hour ('3' for 3:00). An empty answer never matches.
 */
export function matches(v: Value, typed: string): boolean {
  const t = typed.trim();
  switch (v.type) {
    case 'int': return /^\d+$/.test(t) && Number(t) === v.n;
    case 'price': {
      const m = /^(\d*)(?:\.(?:(\d)0*)?)?$/.exec(t);
      if (!m || (m[1] === '' && m[2] === undefined)) return false;
      return Number(m[1] || '0') * 10 + Number(m[2] ?? '0') === v.jiao;
    }
    case 'time': {
      if (v.m === 0 && /^\d+$/.test(t)) return Number(t) === v.h;
      const m = /^(\d+):(\d\d)$/.exec(t);
      return m !== null && Number(m[1]) === v.h && Number(m[2]) === v.m;
    }
  }
}

// ---- values per level ----

const randInt = (lo: number, hi: number, rng: Rng): number => lo + Math.floor(rng() * (hi - lo + 1));
const sameValue = (a: Value, b: Value): boolean => a.type === b.type && digitsOf(a) === digitsOf(b);

/** What a round wants from one of its questions; anything not set is left to chance. */
interface Want { zero?: boolean; rounded?: boolean; type?: 'price' | 'time' }

/** Share of level 3 and 4 numbers that are made to contain a zero (others may by chance). */
const ZERO_SHARE = 0.3;

/** `n` with a zero in it: 305 for three digits, any place after the first for longer ones. */
function withZero(n: number, rng: Rng): number {
  // three digits: always X0Y, the only shape that needs 零 (350 and 300 do not)
  if (n < 1000) return Math.floor(n / 100) * 100 + (n % 10 || randInt(1, 9, rng));
  const s = Array.from(String(n));
  const sure = randInt(1, s.length - 1, rng);
  for (let i = 1; i < s.length; i++) if (i === sure || rng() < 0.5) s[i] = '0';
  return Number(s.join(''));
}

/** `n` cut down to 1–3 leading digits followed by zeros (120,000; 35,600). */
function rounded(n: number, rng: Rng): number {
  const unit = 10 ** (String(n).length - randInt(1, 3, rng));
  return n - (n % unit);
}

function drawPrice(rng: Rng): Value {
  const r = rng();
  if (r < 0.15) return { type: 'price', jiao: randInt(1, 9, rng) };                 // 五毛
  if (r < 0.45) return { type: 'price', jiao: randInt(1, 99, rng) * 10 };           // 十二块
  const kuai = randInt(1, 99, rng);                                                 // 三块五, up to 九十九块五
  return { type: 'price', jiao: kuai * 10 + randInt(1, kuai === 99 ? 5 : 9, rng) };
}

function drawValue(level: Level, rng: Rng, want: Want): Value {
  switch (level) {
    case 1: return { type: 'int', n: randInt(0, 10, rng) };
    case 2: return { type: 'int', n: randInt(11, 99, rng) };
    case 3: case 4: {
      const n = level === 3 ? randInt(100, 999, rng) : randInt(1000, 9999, rng);
      const zero = want.zero ?? rng() < ZERO_SHARE;
      return { type: 'int', n: zero ? withZero(n, rng) : n };
    }
    case 5: {
      // five- and six-digit numbers equally often, rather than nine six-digit ones in ten
      const n = rng() < 0.5 ? randInt(10_000, 99_999, rng) : randInt(100_000, 999_999, rng);
      const round = want.rounded ?? rng() < 0.5;
      return { type: 'int', n: round ? rounded(n, rng) : n };
    }
    case 6: {
      const type = want.type ?? (rng() < 0.5 ? 'price' : 'time');
      if (type === 'price') return drawPrice(rng);
      const r = rng();
      const m = r < 0.25 ? 0 : r < 0.5 ? 30 : randInt(0, 11, rng) * 5;
      return { type: 'time', h: randInt(1, 12, rng), m };
    }
  }
}

// ---- near misses ----

/** Whole numbers a wrong choice may be at each level: level 1 stays in 0–10, later levels may gain or lose a place. */
const MISS_RANGE: Record<1 | 2 | 3 | 4 | 5, [number, number]> = {
  1: [0, 10], 2: [10, 99], 3: [10, 9999], 4: [100, 99_999], 5: [1000, MAX_INT],
};

/** 四 and 十 sound alike: 4 ↔ 10, 14 ↔ 40 ↔ 44. */
const SI_SHI: Record<number, number[]> = { 4: [10], 10: [4], 14: [40, 44], 40: [14, 44], 44: [14, 40] };

/** Digit strings made by swapping two neighbouring digits. */
function swaps(s: string): string[] {
  const out: string[] = [];
  for (let i = 0; i + 1 < s.length; i++) {
    if (s[i] !== s[i + 1]) out.push(s.slice(0, i) + s[i + 1] + s[i] + s.slice(i + 2));
  }
  return out;
}

/** Digit strings with one digit one higher or lower. */
function nudges(s: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) {
    for (const d of [Number(s[i]) - 1, Number(s[i]) + 1]) {
      if (d >= 0 && d <= 9) out.push(s.slice(0, i) + d + s.slice(i + 1));
    }
  }
  return out;
}

/** Strings that are plain numbers without a leading zero, as numbers. */
const asNumbers = (strings: string[]): number[] => strings.filter(s => /^(0|[1-9]\d*)$/.test(s)).map(Number);

/** Wrong whole numbers: [the confusions a learner really makes, one digit off]. */
function intMisses(n: number): [number[], number[]] {
  const s = String(n);
  const shifted: string[] = [s + '0'];                                   // 35 → 350
  if (s.length > 1 && s.endsWith('0')) shifted.push(s.slice(0, -1));    // 350 → 35
  for (let i = 1; i < s.length; i++) {
    shifted.push(s.slice(0, i) + '0' + s.slice(i));                      // 305 → 3005
    if (s[i] === '0') shifted.push(s.slice(0, i) + s.slice(i + 1));     // 3005 → 305
  }
  const tens: number[] = [];
  if (n >= 20 && n <= 90 && n % 10 === 0) tens.push(10 + n / 10);        // 四十 → 十四
  if (n >= 12 && n <= 19) tens.push((n - 10) * 10);                      // 十四 → 四十
  return [[...asNumbers([...swaps(s), ...shifted]), ...tens, ...(SI_SHI[n] ?? [])], asNumbers(nudges(s))];
}

const validJiao = (j: number): boolean => Number.isInteger(j) && j >= 1 && j <= MAX_JIAO;

function priceMisses(jiao: number): [number[], number[]] {
  const kuai = Math.floor(jiao / 10), mao = jiao % 10;
  const close: number[] = [jiao * 10];                                   // 三块五 → 三十五块
  if (mao === 0) close.push(kuai);                                       // 两块 → 两毛
  if (kuai < 10) close.push(mao * 10 + kuai);                            // 三块五 → 五块三
  for (const k of [...asNumbers(swaps(String(kuai))), ...(SI_SHI[kuai] ?? [])]) close.push(k * 10 + mao);
  const off: number[] = [];
  for (const k of asNumbers(nudges(String(kuai)))) off.push(k * 10 + mao);
  for (const m of [mao - 1, mao + 1]) if (m >= 0 && m <= 9) off.push(kuai * 10 + m);
  return [close, off];
}

const validTime = (h: number, m: number): boolean =>
  Number.isInteger(h) && h >= 1 && h <= 12 && Number.isInteger(m) && m >= 0 && m <= 55 && m % 5 === 0;

/** Minutes that sound or look like another: 零五 / 五十 / 十五, 四十 / 十, 半 / the full hour. */
const MINUTE_MIX: Record<number, number[]> = { 5: [50, 15], 50: [5, 15], 15: [50], 40: [10], 10: [40], 0: [30], 30: [0] };
const HOUR_MIX: Record<number, number[]> = { 4: [10], 10: [4], 2: [12], 12: [2] };

function timeMisses(h: number, m: number): [[number, number][], [number, number][]] {
  const close: [number, number][] = [[m, h]];                            // 五点十分 → 十点零五分
  for (const mm of MINUTE_MIX[m] ?? []) close.push([h, mm]);
  for (const hh of HOUR_MIX[h] ?? []) close.push([hh, m]);
  const off: [number, number][] = [[h === 1 ? 12 : h - 1, m], [h === 12 ? 1 : h + 1, m], [h, m - 5], [h, m + 5]];
  return [close, off];
}

/** Three wrong values for a pick question: up to two real confusions, the rest one step off, then anything nearby. */
export function nearMisses(v: Value, level: Level, rng: Rng): Value[] {
  let close: Value[], off: Value[], nearby: (step: number) => Value[];
  if (v.type === 'int') {
    const [lo, hi] = MISS_RANGE[level === 6 ? 5 : level];
    const ints = (ns: number[]): Value[] => ns.filter(n => n >= lo && n <= hi).map(n => ({ type: 'int', n }));
    const [c, o] = intMisses(v.n);
    close = ints(c); off = ints(o);
    nearby = step => ints([v.n - step, v.n + step]);
  } else if (v.type === 'price') {
    const prices = (js: number[]): Value[] => js.filter(validJiao).map(jiao => ({ type: 'price', jiao }));
    const [c, o] = priceMisses(v.jiao);
    close = prices(c); off = prices(o);
    nearby = step => prices([v.jiao - step, v.jiao + step]);
  } else {
    const times = (ts: [number, number][]): Value[] => ts.filter(([h, m]) => validTime(h, m)).map(([h, m]) => ({ type: 'time', h, m }));
    const [c, o] = timeMisses(v.h, v.m);
    close = times(c); off = times(o);
    nearby = step => times([[((v.h - 1 + step) % 12) + 1, v.m], [v.h, (v.m + 5 * step) % 60]]);
  }
  const out: Value[] = [];
  const add = (cands: Value[], max: number): void => {
    for (const c of cands) {
      if (out.length >= max) return;
      if (!sameValue(c, v) && !out.some(o => sameValue(o, c))) out.push(c);
    }
  };
  add(shuffle(close, rng), 2);
  add(shuffle(off, rng), 3);
  add(shuffle(close, rng), 3);
  for (let step = 1; out.length < 3 && step <= 60; step++) add(shuffle(nearby(step), rng), 3);
  return out;
}

// ---- questions ----

const KINDS: Kind[] = ['listen', 'read', 'pick'];
/** How many times a new value is drawn to stay clear of `avoid` before a repeat is accepted. */
const AVOID_TRIES = 200;

function buildQuestion(level: Level, rng: Rng, canListen: boolean, avoid: Value[], want: Want): Question {
  let kind = KINDS[Math.floor(rng() * KINDS.length)];
  if (kind === 'listen' && !canListen) kind = 'read';
  let value = drawValue(level, rng, want);
  for (let i = 0; i < AVOID_TRIES && avoid.some(a => sameValue(a, value)); i++) value = drawValue(level, rng, want);
  const reading = readValue(value);
  const q: Question = { kind, value, reading, digits: digitsOf(value) };
  if (kind !== 'pick') return q;
  const choices = shuffle([reading, ...nearMisses(value, level, rng).map(readValue)], rng);
  return { ...q, choices, answerIndex: choices.findIndex(c => c.hanzi === reading.hanzi) };
}

/** `avoid`: values already used this round; a repeat only happens when the level has nothing else left. */
export function makeQuestion(level: Level, rng: Rng, canListen: boolean, avoid: Value[] = []): Question {
  return buildQuestion(level, rng, canListen, avoid, {});
}

// ---- rounds ----

export function timeLimitMs(level: Level): number {
  return level <= 2 ? 12_000 : level <= 4 ? 15_000 : 20_000;
}

/**
 * `current` is the question on screen and `queue` what follows it; `asked` counts answers given, repeats included;
 * `firstTry` counts questions answered right the first time; `missed` holds each question missed, once.
 */
export interface Round {
  level: Level; queue: Question[]; current: Question | null;
  asked: number; firstTry: number; missed: Question[]; done: boolean;
}

/** What each of a round's ten questions must be, so the level's mix holds in every round and not only on average. */
function roundWants(level: Level, rng: Rng): Want[] {
  const wants: Want[] = Array.from({ length: ROUND_SIZE }, (_, i): Want => {
    if (level === 3 || level === 4) return i < 3 ? { zero: true } : {};
    if (level === 5) return { rounded: i < ROUND_SIZE / 2 };
    if (level === 6) return { type: i < ROUND_SIZE / 2 ? 'price' : 'time' };
    return {};
  });
  return shuffle(wants, rng);
}

export function startRound(level: Level, rng: Rng, canListen: boolean): Round {
  const questions: Question[] = [];
  for (const want of roundWants(level, rng)) {
    questions.push(buildQuestion(level, rng, canListen, questions.map(q => q.value), want));
  }
  return { level, queue: questions.slice(1), current: questions[0], asked: 0, firstTry: 0, missed: [], done: false };
}

/** Records the answer to `current` and moves on. A first miss puts that question back once, at the end. */
export function answerRound(r: Round, correct: boolean): Round {
  const q = r.current;
  if (r.done || !q) return r;
  const repeat = r.missed.includes(q);
  const requeue = !correct && !repeat;
  const queue = requeue ? [...r.queue, q] : r.queue;
  return {
    level: r.level,
    queue: queue.slice(1),
    current: queue[0] ?? null,
    asked: r.asked + 1,
    firstTry: r.firstTry + (correct && !repeat ? 1 : 0),
    missed: requeue ? [...r.missed, q] : r.missed,
    done: queue.length === 0,
  };
}

/** Saves a finished round: keeps the better score and opens the next level at the pass mark. An unfinished round changes nothing. */
export function applyRound(save: Save, r: Round): Save {
  if (!r.done) return save;
  const best = Array.from({ length: 6 }, (_, i) => save.numbers.best[i] ?? 0);
  best[r.level - 1] = Math.max(best[r.level - 1], r.firstTry);
  const opened = r.firstTry >= PASS_MARK ? Math.min(6, r.level + 1) : r.level;
  return { ...save, numbers: { level: Math.max(save.numbers.level, opened), best } };
}
