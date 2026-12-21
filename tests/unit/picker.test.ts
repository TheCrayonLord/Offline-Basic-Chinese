import { describe, expect, test } from 'vitest';
import { checkRefunder, distractors, mulberry32, pickWords, refundNew } from '../../src/core/picker';
import { newSave, openSet, record } from '../../src/core/progress';
import { WORDS, WORD_BY_ID } from '../../src/core/words';

const DAY = 86_400_000, T = 1_800_000_000_000;
const SET1_ID = WORDS.find(w => w.set === 1)!.id;
const rng = mulberry32(1);

describe('mulberry32', () => {
  test('is deterministic and in [0,1)', () => {
    const a = mulberry32(7), b = mulberry32(7);
    for (let i = 0; i < 50; i++) { const x = a(); expect(x).toBe(b()); expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(1); }
  });
});

describe('pickWords', () => {
  test('due words come before new ones', () => {
    const ids = WORDS.filter(w => w.set === 1).slice(0, 3).map(w => w.id);
    let s = newSave();
    for (const id of ids) s = record(s, id, true, T);
    const picks = pickWords(s, { newCount: 0 }, 3, T + 10 * DAY, rng);
    expect(picks.map(p => p.word.id).sort()).toEqual([...ids].sort());
    expect(picks.every(p => p.mode === 'normal')).toBe(true);
  });
  test('lowest level due first, and not-due met words come last', () => {
    const [a, b, c] = WORDS.filter(w => w.set === 1).map(w => w.id);
    let s = record(newSave(), a, true, T);          // level 3, due in 3 days
    s = record(s, b, false, T);                      // level 0, due now
    s = record(s, c, true, T);
    s = record(s, c, true, T + 3 * DAY);             // level 4, due T + 10 days
    const picks = pickWords(s, { newCount: 6 }, 3, T + 100 * DAY, rng);
    expect(picks.map(p => p.word.id).sort()).toEqual([a, b, c].sort());
    const one = pickWords(s, { newCount: 6 }, 1, T + 100 * DAY, rng);
    expect(one[0].word.id).toBe(b);
    const notDue = pickWords(s, { newCount: 6 }, 3, T + 3 * DAY, rng);   // b and a due, c not; others fill after
    expect(notDue).toHaveLength(3);
  });
  test('no more than six new words per session', () => {
    const session = { newCount: 0 };
    const a = pickWords(newSave(), session, 10, T, rng);
    expect(a.length).toBe(6); expect(session.newCount).toBe(6);
    expect(pickWords(newSave(), session, 10, T, rng).length).toBe(0);
  });
  test('new words come from the lowest set first', () => {
    const s = openSet(newSave(), 4);
    const picks = pickWords(s, { newCount: 0 }, 6, T, rng);
    expect(picks.every(p => p.word.set === 1)).toBe(true);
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
    expect(p.length).toBeGreaterThan(0);
    expect(p.every(x => x.word.tags.includes('food'))).toBe(true);
    expect(new Set(p.map(x => x.word.id)).size).toBe(p.length);
  });
  test('does not mutate the save', () => {
    const s = newSave(); const before = JSON.stringify(s);
    pickWords(s, { newCount: 0 }, 6, T, rng);
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('new-word budget refund', () => {
  test('refundNew gives one slot back, never below zero', () => {
    const session = { newCount: 2 };
    refundNew(session); expect(session.newCount).toBe(1);
    refundNew(session); refundNew(session); expect(session.newCount).toBe(0);
  });
  test('checkRefunder refunds only a check pick answered right the first time', () => {
    const session = { newCount: 0 };
    const ref = checkRefunder(session);
    const picks = ref.picked(pickWords(newSave(), session, 3, T, rng));
    expect(picks.every(p => p.mode === 'check')).toBe(true);
    expect(session.newCount).toBe(3);
    ref.answered(picks[0].word.id, true); expect(session.newCount).toBe(2);
    ref.answered(picks[0].word.id, true); expect(session.newCount).toBe(2);     // only the first answer counts
    ref.answered(picks[1].word.id, false); expect(session.newCount).toBe(2);    // missed: it needs learning
    ref.answered(picks[1].word.id, true); expect(session.newCount).toBe(2);
    ref.answered('not-picked', true); expect(session.newCount).toBe(2);
  });
  test('teach picks never refund', () => {
    const session = { newCount: 0 };
    const ref = checkRefunder(session);
    const s = openSet({ ...newSave(), openSets: [] }, 5);
    const picks = ref.picked(pickWords(s, session, 2, T, rng));
    for (const p of picks) ref.answered(p.word.id, true);
    expect(session.newCount).toBe(2);
  });
});

describe('distractors', () => {
  test('never include the answer or its meaning, and cope with tiny pools', () => {
    const a = WORD_BY_ID[SET1_ID];
    const d = distractors(a, 3, newSave(), rng);
    expect(d.length).toBe(3); expect(d.some(w => w.id === a.id || w.english === a.english)).toBe(false);
    expect(new Set(d.map(w => w.id)).size).toBe(3);
    const tiny = distractors(a, 3, { ...newSave(), openSets: [] }, rng, w => w.id === a.id);
    expect(tiny.length).toBe(3); expect(tiny.some(w => w.id === a.id)).toBe(false);
  });
  test('prefers open words sharing a tag', () => {
    const a = WORDS.find(w => w.set <= 3 && w.tags.includes('food'))!;
    const s = newSave();
    for (const w of distractors(a, 2, s, rng)) {
      expect(w.set).toBeLessThanOrEqual(3);
      expect(w.tags.some(t => a.tags.includes(t))).toBe(true);
    }
  });
});
