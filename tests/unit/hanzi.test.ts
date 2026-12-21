import { describe, expect, test } from 'vitest';
import { toneOf, toneSafe, toneVariants, isSingleSyllable, numToHanzi, quantity } from '../../src/core/hanzi';
import type { Word } from '../../src/core/types';

const w = (hanzi: string, pinyin: string): Word => ({ id: 'x', hanzi, pinyin, english: 'x', set: 1, tags: [] });

describe('hanzi helpers', () => {
  test.each([['mā',1],['má',2],['mǎ',3],['mà',4],['ma',5],['nǚ',3],['shuǐ',3],['Zhōng',1],['lǜ',4]])('toneOf %s', (s, t) => expect(toneOf(s)).toBe(t));

  test('toneVariants', () => {
    expect(toneVariants('mǎ')).toEqual(['mā','má','mǎ','mà']);
    expect(toneVariants('hao')).toEqual(['hāo','háo','hǎo','hào']);
    expect(toneVariants('gǒu')).toEqual(['gōu','góu','gǒu','gòu']);
    expect(toneVariants('shuǐ')).toEqual(['shuī','shuí','shuǐ','shuì']);
    expect(toneVariants('nǚ')).toEqual(['nǖ','nǘ','nǚ','nǜ']);
    expect(toneVariants('Zhōng')).toEqual(['Zhōng','Zhóng','Zhǒng','Zhòng']);
  });

  test('isSingleSyllable', () => {
    expect(isSingleSyllable(w('水', 'shuǐ'))).toBe(true);
    expect(isSingleSyllable(w('吗', 'ma'))).toBe(false);
    expect(isSingleSyllable(w('你好', 'nǐ hǎo'))).toBe(false);
  });

  test.each([[0,'零'],[2,'二'],[10,'十'],[11,'十一'],[20,'二十'],[35,'三十五'],[100,'一百'],[105,'一百零五'],[110,'一百一十'],[999,'九百九十九']])
    ('numToHanzi %i', (n, h) => expect(numToHanzi(n)).toBe(h));

  test('quantity uses 两 only for exactly two', () => {
    expect(quantity(1,'碗')).toBe('一碗'); expect(quantity(2,'碗')).toBe('两碗');
    expect(quantity(12,'杯')).toBe('十二杯'); expect(quantity(20,'个')).toBe('二十个');
  });

  test('toneSafe: one syllable and not in TONE_AMBIGUOUS', () => {
    expect(toneSafe(w('水', 'shuǐ'))).toBe(true);
    expect(toneSafe(w('吗', 'ma'))).toBe(false);
    for (const h of ['教', '长', '还', '都', '少', '好', '要', '看', '一', '不', '喂']) expect(toneSafe(w(h, 'hǎo'))).toBe(false);
  });
});
