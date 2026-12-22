import { describe, expect, test } from 'vitest';
import { mulberry32 } from '../../src/core/picker';
import { newSave } from '../../src/core/progress';
import type { Save } from '../../src/core/types';
import {
  readInt, readValue, digitsOf, matches, makeQuestion, nearMisses, startRound, answerRound, applyRound,
  timeLimitMs, ROUND_SIZE, PASS_MARK,
  type Level, type Question, type Round, type Value,
} from '../../src/games/numbers/logic';

const LEVELS: Level[] = [1, 2, 3, 4, 5, 6];
const int = (n: number): Value => ({ type: 'int', n });
const price = (jiao: number): Value => ({ type: 'price', jiao });
const time = (h: number, m: number): Value => ({ type: 'time', h, m });
const hasZero = (n: number) => String(n).slice(1).includes('0');
/** 二 and 两 folded together: two choices that differ only there would both be "right". */
const fold = (hanzi: string) => hanzi.replace(/两/g, '二');

function inRange(level: Level, v: Value): boolean {
  if (level === 6) {
    if (v.type === 'price') return Number.isInteger(v.jiao) && v.jiao >= 1 && v.jiao <= 995;
    if (v.type === 'time') return Number.isInteger(v.h) && v.h >= 1 && v.h <= 12 && v.m >= 0 && v.m <= 55 && v.m % 5 === 0;
    return false;
  }
  if (v.type !== 'int' || !Number.isInteger(v.n)) return false;
  const [lo, hi] = ([[0, 10], [11, 99], [100, 999], [1000, 9999], [10000, 999999]] as const)[level - 1];
  return v.n >= lo && v.n <= hi;
}

/** Plays a round, answering each question with `answer(question, index)`; returns the end state and the questions asked in order. */
function play(level: Level, seed: number, answer: (q: Question, i: number) => boolean): { end: Round; seen: Question[] } {
  let r = startRound(level, mulberry32(seed), true);
  const seen: Question[] = [];
  for (let i = 0; !r.done && i < 100; i++) {
    seen.push(r.current!);
    r = answerRound(r, answer(r.current!, i));
  }
  return { end: r, seen };
}

describe('readInt', () => {
  const TABLE: [number, string][] = [
    [0, '零'], [2, '二'], [10, '十'], [11, '十一'], [20, '二十'], [99, '九十九'], [100, '一百'], [101, '一百零一'],
    [110, '一百一十'], [200, '二百'], [305, '三百零五'], [1000, '一千'], [1005, '一千零五'], [1010, '一千零一十'],
    [2000, '两千'], [2222, '两千二百二十二'], [10000, '一万'], [10050, '一万零五十'], [20000, '两万'],
    [22222, '两万两千二百二十二'], [100000, '十万'], [100500, '十万零五百'], [120000, '十二万'],
    [999999, '九十九万九千九百九十九'],
  ];
  test.each(TABLE)('%i reads %s', (n, hanzi) => { expect(readInt(n).hanzi).toBe(hanzi); });

  test('more zero, 一十 and 两 cases', () => {
    const more: [number, string][] = [
      [1, '一'], [12, '十二'], [19, '十九'], [22, '二十二'], [111, '一百一十一'], [212, '二百一十二'], [220, '二百二十'],
      [350, '三百五十'], [1100, '一千一百'], [1001, '一千零一'], [1050, '一千零五十'], [1500, '一千五百'], [2002, '两千零二'],
      [2020, '两千零二十'], [9090, '九千零九十'], [10001, '一万零一'], [10010, '一万零一十'], [10500, '一万零五百'],
      [12000, '一万两千'], [15000, '一万五千'], [20002, '两万零二'], [100010, '十万零一十'], [105000, '十万五千'],
      [110000, '十一万'], [200000, '二十万'], [220000, '二十二万'], [202020, '二十万两千零二十'], [500005, '五十万零五'],
      [990000, '九十九万'], [101010, '十万一千零一十'],
    ];
    for (const [n, hanzi] of more) expect(readInt(n).hanzi, String(n)).toBe(hanzi);
  });

  test('pinyin', () => {
    expect(readInt(305).pinyin).toBe('sān bǎi líng wǔ');
    expect(readInt(2000).pinyin).toBe('liǎng qiān');
    expect(readInt(0).pinyin).toBe('líng');
    expect(readInt(10).pinyin).toBe('shí');
    expect(readInt(99999).pinyin).toBe('jiǔ wàn jiǔ qiān jiǔ bǎi jiǔ shí jiǔ');
    expect(readInt(12346).pinyin).toBe('yī wàn liǎng qiān sān bǎi sì shí liù');
    expect(readInt(78).pinyin).toBe('qī shí bā');
  });

  test('one pinyin syllable per character, and no doubled or trailing 零, for a spread of numbers', () => {
    const rng = mulberry32(5);
    for (let i = 0; i < 3000; i++) {
      const n = i < 1200 ? i : Math.floor(rng() * 1_000_000);
      const r = readInt(n);
      expect(r.pinyin.split(' ').length, String(n)).toBe(Array.from(r.hanzi).length);
      expect(r.hanzi, String(n)).not.toMatch(/零零/);
      if (n !== 0) { expect(r.hanzi, String(n)).not.toMatch(/零$/); expect(r.hanzi, String(n)).not.toMatch(/^零/); }
    }
  });

  test('different numbers never share a reading, even with 二 and 两 folded', () => {
    const seen = new Map<string, number>();
    const rng = mulberry32(6);
    const check = (n: number) => {
      const key = fold(readInt(n).hanzi);
      if (seen.has(key)) expect(seen.get(key), key).toBe(n);
      seen.set(key, n);
    };
    for (let n = 0; n < 12000; n++) check(n);
    for (let i = 0; i < 5000; i++) check(Math.floor(rng() * 1_000_000));
  });

  test('out-of-range input throws', () => {
    for (const bad of [-1, 1.5, 1_000_000, NaN]) expect(() => readInt(bad)).toThrow(RangeError);
  });
});

describe('readValue', () => {
  test('ints read like readInt', () => {
    expect(readValue(int(305))).toEqual(readInt(305));
  });
  test('prices', () => {
    const table: [number, string][] = [
      [35, '三块五'], [20, '两块'], [22, '两块二'], [120, '十二块'], [5, '五毛'], [2, '两毛'],
      [10, '一块'], [100, '十块'], [105, '十块五'], [200, '二十块'], [222, '二十二块二'], [995, '九十九块五'], [9, '九毛'], [12, '一块二'],
    ];
    for (const [jiao, hanzi] of table) expect(readValue(price(jiao)).hanzi, String(jiao)).toBe(hanzi);
    expect(readValue(price(35)).pinyin).toBe('sān kuài wǔ');
    expect(readValue(price(20)).pinyin).toBe('liǎng kuài');
    expect(readValue(price(2)).pinyin).toBe('liǎng máo');
  });
  test('times', () => {
    const table: [number, number, string][] = [
      [3, 0, '三点'], [2, 0, '两点'], [3, 30, '三点半'], [3, 5, '三点零五分'], [12, 15, '十二点十五分'],
      [3, 15, '三点十五分'], [3, 40, '三点四十分'], [12, 0, '十二点'], [2, 20, '两点二十分'], [10, 10, '十点十分'],
      [11, 55, '十一点五十五分'], [2, 30, '两点半'],
    ];
    for (const [h, m, hanzi] of table) expect(readValue(time(h, m)).hanzi, `${h}:${m}`).toBe(hanzi);
    expect(readValue(time(3, 30)).pinyin).toBe('sān diǎn bàn');
    expect(readValue(time(3, 5)).pinyin).toBe('sān diǎn líng wǔ fēn');
    expect(readValue(time(2, 0)).pinyin).toBe('liǎng diǎn');
  });
});

describe('digitsOf / matches', () => {
  test('ints', () => {
    expect(digitsOf(int(305))).toBe('305'); expect(digitsOf(int(0))).toBe('0');
    expect(matches(int(305), '305')).toBe(true);
    expect(matches(int(305), '0305')).toBe(true);
    expect(matches(int(305), ' 305 ')).toBe(true);
    expect(matches(int(0), '0')).toBe(true); expect(matches(int(0), '00')).toBe(true);
    for (const bad of ['', ' ', '350', '30', '3.05', '305.0', '3:05', 'abc', '-305', '3e2']) expect(matches(int(305), bad), bad).toBe(false);
    expect(matches(int(0), '')).toBe(false);
  });
  test('prices', () => {
    expect(digitsOf(price(35))).toBe('3.5'); expect(digitsOf(price(5))).toBe('0.5');
    expect(digitsOf(price(20))).toBe('2'); expect(digitsOf(price(120))).toBe('12');
    expect(matches(price(35), '3.5')).toBe(true);
    expect(matches(price(35), '3.50')).toBe(true);
    expect(matches(price(35), '03.5')).toBe(true);
    expect(matches(price(35), '35')).toBe(false);
    expect(matches(price(20), '2')).toBe(true); expect(matches(price(20), '2.0')).toBe(true); expect(matches(price(20), '2.00')).toBe(true);
    expect(matches(price(5), '0.5')).toBe(true); expect(matches(price(5), '.5')).toBe(true); expect(matches(price(5), '0.50')).toBe(true);
    for (const bad of ['', '.', '3.', '3.55', '3.05', '5.3', '3:5', '3.5.0', '0.35']) expect(matches(price(35), bad), bad).toBe(false);
    expect(matches(price(5), '5')).toBe(false);
  });
  test('times', () => {
    expect(digitsOf(time(3, 30))).toBe('3:30'); expect(digitsOf(time(12, 5))).toBe('12:05'); expect(digitsOf(time(3, 0))).toBe('3:00');
    expect(matches(time(3, 30), '3:30')).toBe(true);
    expect(matches(time(3, 30), '03:30')).toBe(true);
    expect(matches(time(12, 5), '12:05')).toBe(true);
    expect(matches(time(3, 0), '3:00')).toBe(true);
    for (const bad of ['', ':', '3', '330', '3:3', '3:300', '3.30', '30:3', '3:', ':30', '4:30', '3:35']) expect(matches(time(3, 30), bad), bad).toBe(false);
    expect(matches(time(3, 5), '3:5')).toBe(false);    // would also be how someone types 3:50
    expect(matches(time(3, 50), '3:5')).toBe(false);
    // an on-the-hour time may be typed as the bare hour; any other time may not
    expect(matches(time(3, 0), '3')).toBe(true);
    expect(matches(time(3, 0), '03')).toBe(true);
    expect(matches(time(12, 0), '12')).toBe(true);
    for (const bad of ['4', '30', '300', '3.0', '3:', '']) expect(matches(time(3, 0), bad), bad).toBe(false);
    expect(matches(time(3, 30), '3')).toBe(false);
  });
  test('every generated value matches its own digits', () => {
    for (const level of LEVELS) {
      const rng = mulberry32(40 + level);
      for (let i = 0; i < 300; i++) {
        const q = makeQuestion(level, rng, true);
        expect(matches(q.value, q.digits), q.digits).toBe(true);
      }
    }
  });
});

describe('makeQuestion', () => {
  test.each(LEVELS)('level %i: 300 seeded draws are in range and well formed', level => {
    const rng = mulberry32(100 + level);
    const kinds = new Set<string>(), types = new Set<string>();
    let zeros = 0, rounded = 0;
    for (let i = 0; i < 300; i++) {
      const q = makeQuestion(level, rng, true);
      expect(inRange(level, q.value), JSON.stringify(q.value)).toBe(true);
      expect(q.reading).toEqual(readValue(q.value));
      expect(q.digits).toBe(digitsOf(q.value));
      kinds.add(q.kind); types.add(q.value.type);
      if (q.value.type === 'int') {
        if (hasZero(q.value.n)) zeros++;
        if (/^\d{1,3}0*$/.test(String(q.value.n))) rounded++;
      }
      if (q.kind === 'pick') {
        expect(q.choices).toHaveLength(4);
        expect(new Set(q.choices!.map(c => c.hanzi)).size).toBe(4);
        expect(new Set(q.choices!.map(c => fold(c.hanzi))).size).toBe(4);
        expect(q.choices![q.answerIndex!]).toEqual(q.reading);
        expect(q.choices!.filter(c => c.hanzi === q.reading.hanzi)).toHaveLength(1);
      } else {
        expect(q.choices).toBeUndefined(); expect(q.answerIndex).toBeUndefined();
      }
    }
    expect([...kinds].sort()).toEqual(['listen', 'pick', 'read']);
    if (level === 6) expect([...types].sort()).toEqual(['price', 'time']);
    else expect([...types]).toEqual(['int']);
    if (level === 3 || level === 4) expect(zeros).toBeGreaterThanOrEqual(90);
    if (level === 5) { expect(rounded).toBeGreaterThanOrEqual(120); expect(rounded).toBeLessThanOrEqual(200); }
  });

  test('the three kinds come up about evenly', () => {
    const rng = mulberry32(9);
    const count: Record<string, number> = { listen: 0, read: 0, pick: 0 };
    for (let i = 0; i < 900; i++) count[makeQuestion(2, rng, true).kind]++;
    for (const k of ['listen', 'read', 'pick']) { expect(count[k]).toBeGreaterThan(240); expect(count[k]).toBeLessThan(360); }
  });

  test.each(LEVELS)('level %i: no listen questions when canListen is false', level => {
    const rng = mulberry32(200 + level);
    const kinds = new Set<string>();
    for (let i = 0; i < 300; i++) kinds.add(makeQuestion(level, rng, false).kind);
    expect([...kinds].sort()).toEqual(['pick', 'read']);
  });

  test('the answer is not always in the same place', () => {
    const rng = mulberry32(11);
    const at = new Set<number>();
    for (let i = 0; i < 300; i++) { const q = makeQuestion(3, rng, true); if (q.kind === 'pick') at.add(q.answerIndex!); }
    expect([...at].sort()).toEqual([0, 1, 2, 3]);
  });

  test('avoids the given values', () => {
    const rng = mulberry32(12);
    const avoid = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(int);
    for (let i = 0; i < 50; i++) expect(makeQuestion(1, rng, true, avoid).value).toEqual(int(10));
    // nothing left to choose: still returns a question in range
    expect(inRange(1, makeQuestion(1, rng, true, [...avoid, int(10)]).value)).toBe(true);
  });

  test('same seed, same questions', () => {
    const a = mulberry32(77), b = mulberry32(77);
    for (let i = 0; i < 30; i++) expect(makeQuestion(5, a, true)).toEqual(makeQuestion(5, b, true));
  });
});

describe('nearMisses', () => {
  test.each(LEVELS)('level %i: three distinct values of the same type, none the answer', level => {
    const rng = mulberry32(300 + level);
    for (let i = 0; i < 300; i++) {
      const v = makeQuestion(level, rng, true).value;
      const misses = nearMisses(v, level, rng);
      expect(misses).toHaveLength(3);
      const all = [v, ...misses];
      expect(new Set(all.map(digitsOf)).size).toBe(4);
      expect(new Set(all.map(x => fold(readValue(x).hanzi))).size).toBe(4);
      for (const m of misses) {
        expect(m.type).toBe(v.type);
        if (m.type === 'int') { expect(Number.isInteger(m.n)).toBe(true); expect(m.n).toBeGreaterThanOrEqual(0); expect(m.n).toBeLessThanOrEqual(999999); }
        else expect(inRange(6, m), JSON.stringify(m)).toBe(true);
      }
    }
  });
  test('level 1 choices stay within 0–10', () => {
    const rng = mulberry32(13);
    for (let n = 0; n <= 10; n++) for (let i = 0; i < 20; i++) {
      for (const m of nearMisses(int(n), 1, rng)) expect(inRange(1, m), `${n} -> ${JSON.stringify(m)}`).toBe(true);
    }
  });
  const collect = (v: Value, level: Level): Set<string> => {
    const rng = mulberry32(14);
    const out = new Set<string>();
    for (let i = 0; i < 200; i++) for (const m of nearMisses(v, level, rng)) out.add(digitsOf(m));
    return out;
  };
  test('the classic confusions turn up', () => {
    expect(collect(int(40), 2).has('14')).toBe(true);
    expect(collect(int(14), 2).has('40')).toBe(true);
    expect(collect(int(4), 1).has('10')).toBe(true);
    expect(collect(int(10), 1).has('4')).toBe(true);
    const m305 = collect(int(305), 3);
    expect(m305.has('350')).toBe(true); expect(m305.has('3005')).toBe(true);
    const p = collect(price(35), 6);
    expect(p.has('35')).toBe(true); expect(p.has('5.3')).toBe(true);
    const t = collect(time(3, 5), 6);
    expect(t.has('3:50')).toBe(true);
    expect(collect(time(5, 10), 6).has('10:05')).toBe(true);
  });
  test('near misses are near: the same number of digits give or take one', () => {
    const rng = mulberry32(15);
    for (let i = 0; i < 300; i++) {
      const v = makeQuestion(4, rng, true).value;
      for (const m of nearMisses(v, 4, rng)) expect(Math.abs(digitsOf(m).length - digitsOf(v).length)).toBeLessThanOrEqual(1);
    }
  });
});

describe('rounds', () => {
  test('constants and time limits', () => {
    expect(ROUND_SIZE).toBe(10); expect(PASS_MARK).toBe(8);
    expect(LEVELS.map(timeLimitMs)).toEqual([12000, 12000, 15000, 15000, 20000, 20000]);
  });

  test.each(LEVELS)('level %i: a round starts with ten different questions for that level', level => {
    for (let seed = 1; seed <= 30; seed++) {
      const r = startRound(level, mulberry32(seed), true);
      const all = [r.current!, ...r.queue];
      expect(all).toHaveLength(10);
      expect(r).toMatchObject({ level, asked: 0, firstTry: 0, missed: [], done: false });
      for (const q of all) expect(inRange(level, q.value)).toBe(true);
      expect(new Set(all.map(q => q.value.type + q.digits)).size).toBe(10);
      if (level === 3 || level === 4) {
        expect(all.filter(q => q.value.type === 'int' && hasZero(q.value.n)).length).toBeGreaterThanOrEqual(3);
      }
      if (level === 6) {
        expect(all.filter(q => q.value.type === 'price')).toHaveLength(5);
        expect(all.filter(q => q.value.type === 'time')).toHaveLength(5);
      }
    }
  });

  test('no listen questions in a round when canListen is false', () => {
    for (const level of LEVELS) {
      const r = startRound(level, mulberry32(3), false);
      expect([r.current!, ...r.queue].some(q => q.kind === 'listen')).toBe(false);
    }
  });

  test('ten right answers finish the round with firstTry 10', () => {
    const { end, seen } = play(1, 1, () => true);
    expect(end.done).toBe(true); expect(end.firstTry).toBe(10); expect(end.asked).toBe(10);
    expect(end.current).toBeNull(); expect(end.queue).toEqual([]); expect(end.missed).toEqual([]);
    expect(seen).toHaveLength(10);
  });

  test('one miss: that question comes back last, firstTry 9, 11 asked', () => {
    const { end, seen } = play(2, 2, (_q, i) => i !== 3);
    expect(end.done).toBe(true); expect(end.firstTry).toBe(9); expect(end.asked).toBe(11);
    expect(seen).toHaveLength(11);
    expect(seen[10]).toBe(seen[3]);
    expect(seen.slice(0, 10).filter(q => q === seen[3])).toHaveLength(1);
    expect(end.missed).toEqual([seen[3]]);
  });

  test('a second miss on the repeat is not queued again', () => {
    const { end, seen } = play(2, 2, (_q, i) => i !== 3 && i !== 10);
    expect(end.done).toBe(true); expect(end.firstTry).toBe(9); expect(end.asked).toBe(11);
    expect(seen).toHaveLength(11);
    expect(end.missed).toEqual([seen[3]]);
  });

  test('a right answer on the repeat does not count as first try', () => {
    const { end } = play(3, 4, (_q, i) => i >= 2);
    expect(end.firstTry).toBe(8); expect(end.asked).toBe(12); expect(end.missed).toHaveLength(2);
  });

  test('all wrong: twenty asked, firstTry 0', () => {
    const { end, seen } = play(1, 5, () => false);
    expect(end.done).toBe(true); expect(end.firstTry).toBe(0); expect(end.asked).toBe(20);
    expect(seen.slice(10)).toEqual(seen.slice(0, 10));
  });

  test('missing the last question still brings it back', () => {
    const { end, seen } = play(1, 6, (_q, i) => i !== 9);
    expect(end.asked).toBe(11); expect(seen[10]).toBe(seen[9]); expect(end.firstTry).toBe(9);
  });

  test('answerRound does not change its argument, and a finished round stays as it is', () => {
    const r = startRound(1, mulberry32(7), true);
    const copy = structuredClone(r);
    answerRound(r, false);
    expect(r).toEqual(copy);
    const { end } = play(1, 7, () => true);
    expect(answerRound(end, true)).toEqual(end);
    expect(answerRound(end, false)).toEqual(end);
  });
});

describe('applyRound', () => {
  /** A finished round with exactly `right` first-try answers. */
  const finished = (level: Level, right: number): Round => {
    const { end } = play(level, 20 + level, (_q, i) => i < right || i >= 10);
    expect(end.done).toBe(true); expect(end.firstTry).toBe(right);
    return end;
  };
  const withNumbers = (level: number, best: number[]): Save => ({ ...newSave(), numbers: { level, best } });

  test('a new save has level 1 open and no best scores', () => {
    expect(newSave().numbers).toEqual({ level: 1, best: [0, 0, 0, 0, 0, 0] });
  });
  test('8 first-try answers at level 1 open level 2 and set best[0]', () => {
    const s = applyRound(newSave(), finished(1, 8));
    expect(s.numbers).toEqual({ level: 2, best: [8, 0, 0, 0, 0, 0] });
  });
  test('7 does not open the next level', () => {
    const s = applyRound(newSave(), finished(1, 7));
    expect(s.numbers).toEqual({ level: 1, best: [7, 0, 0, 0, 0, 0] });
  });
  test('level 6 never opens a seventh', () => {
    const s = applyRound(withNumbers(6, [9, 9, 9, 9, 9, 0]), finished(6, 10));
    expect(s.numbers).toEqual({ level: 6, best: [9, 9, 9, 9, 9, 10] });
  });
  test('best never goes down, and replaying a lower level does not close later ones', () => {
    const s = applyRound(withNumbers(4, [10, 9, 8, 0, 0, 0]), finished(1, 3));
    expect(s.numbers).toEqual({ level: 4, best: [10, 9, 8, 0, 0, 0] });
    const s2 = applyRound(withNumbers(4, [10, 9, 8, 0, 0, 0]), finished(2, 10));
    expect(s2.numbers).toEqual({ level: 4, best: [10, 10, 8, 0, 0, 0] });
  });
  test('an unfinished round changes nothing', () => {
    let r = startRound(1, mulberry32(1), true);
    for (let i = 0; i < 9; i++) r = answerRound(r, true);
    expect(r.done).toBe(false);
    const save = newSave();
    expect(applyRound(save, r)).toBe(save);
  });
  test('does not mutate the save or touch anything but numbers', () => {
    const save = newSave(); const copy = structuredClone(save);
    const s = applyRound(save, finished(1, 10));
    expect(save).toEqual(copy);
    expect({ ...s, numbers: copy.numbers }).toEqual(copy);
  });
});

describe('review fixes', () => {
  test('a whole price typed with a trailing dot is right', () => {
    expect(matches({ type: 'price', jiao: 30 }, '3.')).toBe(true);
    expect(matches({ type: 'price', jiao: 35 }, '3.')).toBe(false);
    expect(matches({ type: 'price', jiao: 30 }, '.')).toBe(false);
  });
  test('every level 3 round has at least three numbers read with 零', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const r = startRound(3, mulberry32(seed), true);
      const all = [r.current!, ...r.queue];
      expect(all.filter(q => q.reading.hanzi.includes('零')).length, String(seed)).toBeGreaterThanOrEqual(3);
    }
  });
});
