import { describe, expect, test } from 'vitest';
import { SET_NAMES, WORDS, WORD_BY_ID } from '../../src/core/words';

describe('word list', () => {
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
  test('WORDS is in set order', () => {
    for (let i = 1; i < WORDS.length; i++) expect(WORDS[i].set).toBeGreaterThanOrEqual(WORDS[i - 1].set);
  });
  test('WORD_BY_ID finds every word and SET_NAMES has twelve themes', () => {
    for (const w of WORDS) expect(WORD_BY_ID[w.id]).toBe(w);
    expect(SET_NAMES).toHaveLength(12);
    expect(SET_NAMES[0]).toBe('Greetings and home');
    expect(SET_NAMES[11]).toBe('City and travel');
  });
  test('stall items are food or drink with a measure word that is itself a word and a price of 1-20', () => {
    const stall = WORDS.filter(w => w.stall);
    for (const w of stall) {
      const s = w.stall!;
      expect(w.tags.some(t => t === 'food' || t === 'drink')).toBe(true);
      expect(WORDS.some(m => m.hanzi === s.measure)).toBe(true);
      expect(Number.isInteger(s.price)).toBe(true);
      expect(s.price).toBeGreaterThanOrEqual(1); expect(s.price).toBeLessThanOrEqual(20);
      expect(s.icon).toMatch(/^[a-z_]+$/);
    }
    expect(new Set(stall.map(w => w.stall!.icon)).size).toBe(stall.length);
  });
  test('the first four stall words use only 个, 碗 and 杯 (day-one measure words)', () => {
    const first = WORDS.filter(w => w.set <= 3 && w.stall).slice(0, 4);
    for (const w of first) expect(['个', '碗', '杯']).toContain(w.stall!.measure);
  });
  test('pinyin uses tone marks: every syllable has only pinyin letters', () => {
    const syllable = /^[a-zA-ZāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜüĀÁǍÀĒÉĚÈŌÓǑÒ]+$/;
    for (const w of WORDS)
      for (const syl of w.pinyin.split(' ')) expect(syl, `${w.hanzi} ${w.pinyin}`).toMatch(syllable);
  });
  test('no two words share an English meaning, so a multiple-choice answer is never ambiguous', () => {
    const owner = new Map<string, string>();
    for (const w of WORDS)
      for (const gloss of w.english.split('; ')) {
        expect(owner.get(gloss), `"${gloss}" is used by ${owner.get(gloss)} and ${w.hanzi}`).toBeUndefined();
        owner.set(gloss, w.hanzi);
      }
  });
  test('word id mian is 面 (used by stall orders)', () => {
    expect(WORD_BY_ID.mian.hanzi).toBe('面');
  });
});
