// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { newSave, record } from '../../src/core/progress';
import { load, persist } from '../../src/core/store';
import { WORDS } from '../../src/core/words';

const T = 1_800_000_000_000;
const SET1_ID = WORDS.find(w => w.set === 1)!.id;

beforeEach(() => localStorage.clear());
afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

describe('store', () => {
  test('empty storage gives a fresh save', () => { expect(load()).toEqual(newSave()); });
  test('round trip', () => {
    const s = record(newSave(), SET1_ID, true, T); persist(s); expect(load()).toEqual(s);
  });
  test('invalid JSON gives a fresh save', () => {
    localStorage.setItem('zh-games-v1', '{oops'); expect(load()).toEqual(newSave());
  });
  test('non-object JSON gives a fresh save', () => {
    for (const raw of ['null', '42', '"x"', '[1,2]']) {
      localStorage.setItem('zh-games-v1', raw); expect(load()).toEqual(newSave());
    }
  });
  test('missing fields are filled from defaults, known fields kept', () => {
    localStorage.setItem('zh-games-v1', JSON.stringify({ version: 1, coins: 7 }));
    const s = load(); expect(s.coins).toBe(7); expect(s.stall.day).toBe(1); expect(s.settings.pinyin).toBe('mistake');
  });
  test('nested partial objects keep their known fields', () => {
    localStorage.setItem('zh-games-v1', JSON.stringify({ version: 1, stall: { day: 4 }, settings: { sound: false } }));
    const s = load();
    expect(s.stall.day).toBe(4); expect(s.stall.upgrades).toEqual({ patience: 0, tray: 0 }); expect(s.stall.menu).toEqual(newSave().stall.menu);
    expect(s.settings).toEqual({ sound: false, pinyin: 'mistake' });
  });
  test('fields of the wrong type fall back to defaults', () => {
    localStorage.setItem('zh-games-v1', JSON.stringify({ version: 1, coins: 'lots', openSets: 'all', settings: 5, words: { a: 'bad' } }));
    const s = load();
    expect(s.coins).toBe(0); expect(s.openSets).toEqual([1, 2, 3]); expect(s.settings).toEqual(newSave().settings); expect(s.words).toEqual({});
  });
  test('valid word states survive load', () => {
    const s = record(newSave(), SET1_ID, true, T);
    localStorage.setItem('zh-games-v1', JSON.stringify({ ...s, words: { ...s.words, junk: null } }));
    expect(load().words).toEqual(s.words);
  });
  test('load survives a throwing getItem', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    expect(load()).toEqual(newSave());
  });
  test('persist writes under zh-games-v1', () => {
    persist(newSave()); expect(JSON.parse(localStorage.getItem('zh-games-v1')!)).toEqual(newSave());
  });
  test('persist survives a throwing localStorage', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    expect(() => persist(newSave())).not.toThrow();
  });
  test('optional stall.toIntroduce round-trips, is absent by default, and ignores wrong types', () => {
    expect('toIntroduce' in load().stall).toBe(false);
    const s = newSave(); s.stall.toIntroduce = ['jiaozi', 'tang'];
    persist(s); expect(load().stall.toIntroduce).toEqual(['jiaozi', 'tang']);
    for (const bad of [5, 'tang', [1, 2], null]) {
      localStorage.setItem('zh-games-v1', JSON.stringify({ ...s, stall: { ...s.stall, toIntroduce: bad } }));
      expect('toIntroduce' in load().stall).toBe(false);
    }
  });
  test('a stale stall.lastBought is dropped on load', () => {
    const s = newSave();
    localStorage.setItem('zh-games-v1', JSON.stringify({ ...s, stall: { ...s.stall, lastBought: 'jiaozi' } }));
    expect('lastBought' in load().stall).toBe(false); expect('toIntroduce' in load().stall).toBe(false);
  });
  test('repairs out-of-range values on load', () => {
    const s = newSave();
    localStorage.setItem('zh-games-v1', JSON.stringify({
      ...s, openSets: [5, 'x', 0, 13, 2.5, 5, 4], journey: { stage: 40, stars: [] }, settings: { sound: true, pinyin: 'sometimes' },
    }));
    const got = load();
    expect([...got.openSets].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
    expect(got.journey.stage).toBe(12);
    expect(got.settings.pinyin).toBe('mistake');
    localStorage.setItem('zh-games-v1', JSON.stringify({ ...s, openSets: [], journey: { stage: 0, stars: [] } }));
    expect(load().openSets).toEqual([1, 2, 3]); expect(load().journey.stage).toBe(1);
    localStorage.setItem('zh-games-v1', JSON.stringify({ ...s, journey: { stage: 2.5, stars: [] } }));
    expect(load().journey.stage).toBe(1);
  });
  test('a word state with a non-integer or out-of-range level is dropped', () => {
    const good = record(newSave(), SET1_ID, true, T).words[SET1_ID];
    localStorage.setItem('zh-games-v1', JSON.stringify({ ...newSave(), words: {
      a: { ...good, level: 2.5 }, b: { ...good, level: 6 }, c: { ...good, level: -1 }, [SET1_ID]: good } }));
    expect(load().words).toEqual({ [SET1_ID]: good });
  });
});
