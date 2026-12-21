import { describe, expect, test } from 'vitest';
import { INTERVAL_MS, isOpen, markTaught, newSave, openSet, openWord, record, touchStreak } from '../../src/core/progress';
import { WORDS, WORD_BY_ID } from '../../src/core/words';

const DAY = 86_400_000, T = 1_800_000_000_000;
const SET1_ID = WORDS.find(w => w.set === 1)!.id;
const SET5_ID = WORDS.find(w => w.set === 5)!.id;

describe('progress', () => {
  test('newSave defaults', () => {
    const s = newSave();
    expect(s.openSets).toEqual([1, 2, 3]);
    expect(s.stall.day).toBe(1);
    expect(s.stall.upgrades).toEqual({ patience: 0, tray: 0 });
    expect(s.journey).toEqual({ stage: 1, stars: [] });
    expect(s.settings).toEqual({ sound: true, pinyin: 'mistake' });
    const expected = WORDS.filter(w => w.set <= 3 && w.stall).slice(0, 4).map(w => w.id);
    expect(expected).toHaveLength(4);
    expect(s.stall.menu).toEqual(expected);
  });
  test('INTERVAL_MS', () => {
    expect(INTERVAL_MS).toEqual([0, 600_000, DAY, 3 * DAY, 7 * DAY, 21 * DAY]);
  });
  test('first correct meeting in sets 1-3 jumps to level 3', () => {
    const s = record(newSave(), SET1_ID, true, T);
    expect(s.words[SET1_ID]).toMatchObject({ level: 3, taught: true, seen: 1, lastSeen: T, due: T + 3 * DAY });
  });
  test('first wrong meeting marks the word as needing teaching', () => {
    expect(record(newSave(), SET1_ID, false, T).words[SET1_ID]).toMatchObject({ level: 0, taught: false, seen: 1, due: T });
  });
  test('a taught word climbs one level per correct answer', () => {
    let s = markTaught(newSave(), SET5_ID, T);
    expect(s.words[SET5_ID]).toMatchObject({ level: 0, taught: true, due: T });
    s = record(s, SET5_ID, true, T); expect(s.words[SET5_ID].level).toBe(1);
    expect(s.words[SET5_ID].due).toBe(T + 600_000);
    let now = T;
    for (let i = 0; i < 9; i++) { now = s.words[SET5_ID].due; s = record(s, SET5_ID, true, now); }
    expect(s.words[SET5_ID].level).toBe(5); expect(s.words[SET5_ID].due).toBe(now + 21 * DAY);
  });
  test('a never-met set 5 word answered without teaching starts from level 0', () => {
    const right = record(newSave(), SET5_ID, true, T).words[SET5_ID];
    expect(right).toMatchObject({ level: 1, taught: true, due: T + 600_000 });
    const wrong = record(newSave(), SET5_ID, false, T).words[SET5_ID];
    expect(wrong).toMatchObject({ level: 0, taught: true, due: T });
  });
  test('a right answer before the word is due counts as seen but gains no level', () => {
    let s = record(newSave(), SET1_ID, true, T);            // level 3, due T + 3 days
    const before = s.words[SET1_ID];
    s = record(s, SET1_ID, true, T + DAY);
    expect(s.words[SET1_ID]).toEqual({ ...before, seen: 2, lastSeen: T + DAY });
    s = record(s, SET1_ID, true, T + 3 * DAY);              // due now: climbs
    expect(s.words[SET1_ID]).toMatchObject({ level: 4, due: T + 3 * DAY + 7 * DAY, seen: 3 });
    s = record(s, SET1_ID, false, T + 3 * DAY + 1);         // wrong before due still drops
    expect(s.words[SET1_ID]).toMatchObject({ level: 2, due: T + 3 * DAY + 1 });
  });
  test('a miss drops two levels, not below zero, and is due now', () => {
    let s = record(newSave(), SET1_ID, true, T);            // level 3
    s = record(s, SET1_ID, false, T + 5); expect(s.words[SET1_ID]).toMatchObject({ level: 1, due: T + 5, seen: 2, lastSeen: T + 5 });
    s = record(s, SET1_ID, false, T + 6); expect(s.words[SET1_ID].level).toBe(0);
  });
  test('record does not mutate its input', () => {
    const a = newSave(); const before = JSON.stringify(a);
    record(a, SET1_ID, true, T); markTaught(a, SET5_ID, T); openSet(a, 5); openWord(a, SET5_ID); touchStreak(a, '2026-12-21');
    expect(a.words).toEqual({}); expect(JSON.stringify(a)).toBe(before);
  });
  test('markTaught keeps level and seen of an existing word', () => {
    let s = record(newSave(), SET1_ID, false, T);
    s = markTaught(s, SET1_ID, T + 9);
    expect(s.words[SET1_ID]).toMatchObject({ level: 0, taught: true, seen: 1, due: T + 9 });
  });
  test('unlocking', () => {
    const s = newSave(); const w5 = WORD_BY_ID[SET5_ID];
    expect(isOpen(s, w5)).toBe(false);
    expect(isOpen(openWord(s, SET5_ID), w5)).toBe(true);
    expect(isOpen(openSet(s, 5), w5)).toBe(true);
    expect(openSet(openSet(s, 5), 5).openSets.filter(n => n === 5).length).toBe(1);
    expect(openWord(openWord(s, SET5_ID), SET5_ID).earlyWords).toEqual([SET5_ID]);
  });
  test('streak', () => {
    let s = touchStreak(newSave(), '2026-12-21'); expect(s.streak.count).toBe(1);
    s = touchStreak(s, '2026-12-21'); expect(s.streak.count).toBe(1);
    s = touchStreak(s, '2026-12-22'); expect(s.streak.count).toBe(2);
    expect(s.streak.lastDay).toBe('2026-12-22');
    s = touchStreak(s, '2026-12-24'); expect(s.streak.count).toBe(1);
  });
  test('streak crosses month and year ends', () => {
    let s = touchStreak(newSave(), '2026-12-31');
    s = touchStreak(s, '2027-01-01'); expect(s.streak.count).toBe(2);
  });
});
