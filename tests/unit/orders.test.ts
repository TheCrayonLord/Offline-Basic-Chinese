import { describe, expect, test } from 'vitest';
import { WORDS, WORD_BY_ID } from '../../src/core/words';
import { mulberry32 } from '../../src/core/picker';
import type { Word } from '../../src/core/types';
import {
  kindsForDay, makeOrder, trayMatches, changeDue, changeChoices, plainText, orderTotal, numberWordIds,
  type CustomerKind, type Line, type Order,
} from '../../src/games/stall/orders';

const hz = (h: string) => WORDS.find(w => w.hanzi === h)!;
const MENU: Word[] = WORDS.filter(w => w.stall);
const MIAN = hz('面'), CHA = hz('茶');
const TWO: Word[] = [MIAN, CHA];
const KINDS: CustomerKind[] = ['plain', 'paying', 'greeting', 'negated', 'family', 'timed'];
const lineSum = (o: { lines: Line[] }) => o.lines.reduce((s, l) => s + l.qty, 0);
const priceTotal = (lines: Line[]) => lines.reduce((s, l) => s + WORD_BY_ID[l.wordId].stall!.price * l.qty, 0);

describe('orders', () => {
  test('menu data assumptions', () => {
    expect(MIAN.stall).toBeTruthy(); expect(CHA.stall).toBeTruthy();
    expect(MENU.length).toBeGreaterThan(3);
  });

  test('kinds unlock on days 1,3,5,7,9,11', () => {
    expect(kindsForDay(1)).toEqual(['plain']);
    expect(kindsForDay(2)).toEqual(['plain']);
    expect(kindsForDay(3)).toEqual(['plain', 'paying']);
    expect(kindsForDay(4)).toEqual(['plain', 'paying']);
    expect(kindsForDay(5)).toEqual(['plain', 'paying', 'greeting']);
    expect(kindsForDay(7)).toEqual(['plain', 'paying', 'greeting', 'negated']);
    expect(kindsForDay(9).length).toBe(5);
    expect(kindsForDay(11).length).toBe(6);
  });

  test('plain order text and total from a deterministic path', () => {
    const lines: Line[] = [{ wordId: MIAN.id, qty: 2 }, { wordId: CHA.id, qty: 1 }];
    expect(plainText(lines, TWO)).toBe('两碗面，一杯茶');
    expect(orderTotal(lines, TWO)).toBe(2 * MIAN.stall!.price + CHA.stall!.price);
  });

  test('plain order from makeOrder is consistent with its lines', () => {
    for (let s = 0; s < 50; s++) {
      const o = makeOrder(8, MENU, mulberry32(s), 'plain');
      expect(o.kind).toBe('plain');
      expect(o.text).toBe(plainText(o.lines, MENU));
      expect(o.total).toBe(priceTotal(o.lines));
      expect(o.pinyin.length).toBeGreaterThan(0);
      expect(o.pinyin).not.toMatch(/\d/);
    }
  });

  test('pinyin is built from word pinyin, clauses split by ", "', () => {
    // find a seed giving two lines on day 8 with the 2-item menu
    for (let s = 0; s < 200; s++) {
      const o = makeOrder(8, TWO, mulberry32(s), 'plain');
      if (o.lines.length === 2) {
        const parts = o.pinyin.split(', ');
        expect(parts.length).toBe(2);
        o.lines.forEach((l, i) => expect(parts[i].endsWith(WORD_BY_ID[l.wordId].pinyin)).toBe(true));
        return;
      }
    }
    throw new Error('no two-line order found');
  });

  test('day 1 orders have one line with qty 1-3', () => {
    for (let s = 0; s < 200; s++) {
      const o = makeOrder(1, MENU, mulberry32(s));
      expect(o.kind).toBe('plain');
      expect(o.lines.length).toBe(1);
      expect(o.lines[0].qty).toBeGreaterThanOrEqual(1);
      expect(o.lines[0].qty).toBeLessThanOrEqual(3);
    }
  });

  test('line counts and quantities grow with the day', () => {
    let max3 = 0, max6 = 0, maxQ4 = 0, maxQ9 = 0;
    for (let s = 0; s < 300; s++) {
      max3 = Math.max(max3, makeOrder(3, MENU, mulberry32(s), 'plain').lines.length);
      max6 = Math.max(max6, makeOrder(8, MENU, mulberry32(s), 'plain').lines.length);
      for (const l of makeOrder(4, MENU, mulberry32(s), 'plain').lines) maxQ4 = Math.max(maxQ4, l.qty);
      for (const l of makeOrder(9, MENU, mulberry32(s), 'plain').lines) maxQ9 = Math.max(maxQ9, l.qty);
    }
    expect(max3).toBe(2); expect(max6).toBe(3); expect(maxQ4).toBe(3); expect(maxQ9).toBe(5);
  });

  test('lines never repeat an item', () => {
    for (let s = 0; s < 200; s++) {
      for (const kind of KINDS) {
        const o = makeOrder(11, MENU, mulberry32(s), kind);
        const ids = o.lines.map(l => l.wordId);
        expect(new Set(ids).size).toBe(ids.length);
      }
    }
  });

  test('trayMatches ignores order of lines, rejects extra, missing or wrong qty', () => {
    const order: Order = { kind: 'plain', lines: [{ wordId: 'a', qty: 2 }, { wordId: 'b', qty: 1 }],
      text: '', pinyin: '', wordIds: [], total: 0 };
    expect(trayMatches(order, [{ wordId: 'a', qty: 2 }, { wordId: 'b', qty: 1 }])).toBe(true);
    expect(trayMatches(order, [{ wordId: 'b', qty: 1 }, { wordId: 'a', qty: 2 }])).toBe(true);
    expect(trayMatches(order, [{ wordId: 'a', qty: 1 }, { wordId: 'a', qty: 1 }, { wordId: 'b', qty: 1 }])).toBe(true);
    expect(trayMatches(order, [{ wordId: 'a', qty: 2 }])).toBe(false);
    expect(trayMatches(order, [{ wordId: 'a', qty: 3 }, { wordId: 'b', qty: 1 }])).toBe(false);
    expect(trayMatches(order, [{ wordId: 'a', qty: 2 }, { wordId: 'b', qty: 1 }, { wordId: 'c', qty: 1 }])).toBe(false);
    expect(trayMatches(order, [{ wordId: 'a', qty: 2 }, { wordId: 'b', qty: 1 }, { wordId: 'c', qty: 0 }])).toBe(true);
    expect(trayMatches(order, [])).toBe(false);
    const greet: Order = { ...order, kind: 'greeting', lines: [] };
    expect(trayMatches(greet, [])).toBe(true);
    expect(trayMatches(greet, [{ wordId: 'a', qty: 1 }])).toBe(false);
  });

  test('negated order names an item that is not in lines and contains 不要', () => {
    for (let s = 0; s < 100; s++) {
      const o = makeOrder(8, MENU, mulberry32(s), 'negated');
      expect(o.kind).toBe('negated');
      expect(o.text.startsWith('我要')).toBe(true);
      const [wanted, unwanted] = o.text.split('，不要');
      expect(unwanted).toBeTruthy();
      const unwantedWord = MENU.find(w => w.hanzi === unwanted)!;
      expect(unwantedWord).toBeTruthy();
      expect(o.lines.some(l => l.wordId === unwantedWord.id)).toBe(false);
      expect(wanted).toBe('我要' + plainText(o.lines, MENU));
      expect(o.pinyin).toContain('yào');
      expect(o.total).toBe(priceTotal(o.lines));
      expect(o.wordIds).toContain('bu');
      expect(o.wordIds).toContain('yao');
      expect(o.wordIds).toContain(unwantedWord.id);
    }
  });

  test('family order merges lines across speakers', () => {
    // 1-item menu: both people must order the same thing
    const o = makeOrder(10, [MIAN], mulberry32(1), 'family');
    expect(o.kind).toBe('family');
    const m = o.text.match(/^(.{2})要(.+)，(.{2})要(.+)$/)!;
    expect(m).toBeTruthy();
    expect(m[1]).not.toBe(m[3]);
    expect(o.lines.length).toBe(1);
    expect(o.lines[0].wordId).toBe(MIAN.id);
    expect(o.lines[0].qty).toBeGreaterThanOrEqual(2);
    expect(o.total).toBe(MIAN.stall!.price * o.lines[0].qty);
    expect(trayMatches(o, o.lines)).toBe(true);
  });

  test('family order records the numbers each person said, not the merged total', () => {
    const num = (h: string) => WORDS.find(w => w.hanzi === h)?.id;
    let checked = 0;
    for (let seed = 0; seed < 200; seed++) {
      const o = makeOrder(10, [MIAN], mulberry32(seed), 'family');
      const said = o.text.split('，').map(part => part.match(/要(.)碗/)![1]);
      const total = o.lines[0].qty;
      for (const h of said) expect(o.wordIds).toContain(num(h));
      const merged = total === 2 ? '两' : '零一二三四五六七八九十'[total];
      if (!said.includes(merged)) { expect(o.wordIds).not.toContain(num(merged)); checked++; }
    }
    expect(checked).toBeGreaterThan(20);
  });

  test('change choices never include zero, and never go below one', () => {
    for (let paid = 10; paid <= 20; paid++) {
      const o = { ...makeOrder(3, [MIAN], mulberry32(1), 'plain'), kind: 'paying' as const };
      const due1 = { ...o, total: paid - 1, paid };
      for (let s = 0; s < 30; s++) for (const c of changeChoices(due1, mulberry32(s))) expect(c).toBeGreaterThanOrEqual(1);
      expect(changeChoices(due1, mulberry32(1))).toContain(1);
    }
  });

  test('numberWordIds says 2 as 两 and adds measure characters', () => {
    const id = (h: string) => WORDS.find(w => w.hanzi === h)!.id;
    expect(numberWordIds(2, '块')).toEqual([id('两'), id('块')]);
    expect(numberWordIds(15, '点')).toEqual([id('十'), id('五'), id('点')]);
  });

  test('family order with a bigger menu: speakers differ, total matches merged lines', () => {
    const family = ['爸爸', '妈妈', '哥哥', '姐姐', '弟弟', '妹妹'];
    for (let s = 0; s < 100; s++) {
      const o = makeOrder(10, MENU, mulberry32(s), 'family');
      const [a, b] = o.text.split('，');
      const pa = family.find(f => a.startsWith(f + '要'))!, pb = family.find(f => b.startsWith(f + '要'))!;
      expect(pa).toBeTruthy(); expect(pb).toBeTruthy(); expect(pa).not.toBe(pb);
      expect(o.total).toBe(priceTotal(o.lines));
      const ids = o.lines.map(l => l.wordId);
      expect(new Set(ids).size).toBe(ids.length);
      expect(o.wordIds.some(id => WORD_BY_ID[id].tags.includes('family'))).toBe(true);
    }
  });

  test('paying: paid is a note above the total and changeChoices has 4 distinct values including changeDue', () => {
    let paying = 0;
    for (let s = 0; s < 300; s++) {
      const o = makeOrder(12, MENU, mulberry32(s), 'paying');
      if (o.kind === 'plain') { expect(o.total).toBeGreaterThanOrEqual(100); expect(o.paid).toBeUndefined(); continue; }
      paying++;
      expect([10, 20, 50, 100]).toContain(o.paid);
      expect(o.paid!).toBeGreaterThan(o.total);
      // smallest such note
      expect([10, 20, 50, 100].filter(n => n > o.total)[0]).toBe(o.paid);
      const due = changeDue(o);
      expect(due).toBe(o.paid! - o.total);
      const ch = changeChoices(o, mulberry32(s + 1000));
      expect(ch.length).toBe(4);
      expect(new Set(ch).size).toBe(4);
      expect(ch).toContain(due);
      for (const c of ch) { expect(Number.isInteger(c)).toBe(true); expect(c).toBeGreaterThanOrEqual(1); expect(Math.abs(c - due)).toBeLessThanOrEqual(10); }
    }
    expect(paying).toBeGreaterThan(100);
  });

  test('paying falls back to plain when the total is 100 or more', () => {
    const pricey = [{ ...MIAN, stall: { icon: 'x', measure: '碗' as const, price: 20 } }];
    let fell = false;
    for (let s = 0; s < 300; s++) {
      const o = makeOrder(12, pricey, mulberry32(s), 'paying');
      if (o.total >= 100) { expect(o.kind).toBe('plain'); fell = true; } else expect(o.kind).toBe('paying');
    }
    expect(fell).toBe(true);
  });

  test('greeting has three options including the answer and empty lines', () => {
    const pairs: Record<string, string> = { '你好！': '你好', '谢谢！': '不客气', '再见！': '再见' };
    const seen = new Set<string>();
    for (let s = 0; s < 100; s++) {
      const o = makeOrder(6, MENU, mulberry32(s), 'greeting');
      expect(o.kind).toBe('greeting');
      expect(o.lines).toEqual([]);
      expect(o.total).toBe(0);
      expect(o.reply!.options.length).toBe(3);
      expect(new Set(o.reply!.options).size).toBe(3);
      expect(o.reply!.options).toContain(o.reply!.answer);
      expect(o.reply!.answer).toBe(pairs[o.text]);
      expect(o.pinyin.length).toBeGreaterThan(0);
      seen.add(o.text);
    }
    expect(seen.size).toBe(3);
  });

  test('timed order starts with the hour and 点来', () => {
    const hours = new Set<number>();
    for (let s = 0; s < 300; s++) {
      const o = makeOrder(12, MENU, mulberry32(s), 'timed');
      expect(o.kind).toBe('timed');
      const h = o.readyAt!;
      expect(h).toBeGreaterThanOrEqual(1); expect(h).toBeLessThanOrEqual(12);
      hours.add(h);
      const word = h === 2 ? '两' : ['', '一', '', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'][h];
      expect(o.text.startsWith(word + '点来，')).toBe(true);
      expect(o.text.slice((word + '点来，').length)).toBe(plainText(o.lines, MENU));
      expect(o.wordIds).toContain('dian'); expect(o.wordIds).toContain('lai');
    }
    expect(hours.size).toBe(12);
  });

  test('wordIds covers items, measure words and structure words', () => {
    const n = makeOrder(8, MENU, mulberry32(3), 'negated');
    for (const l of n.lines) {
      const w = WORD_BY_ID[l.wordId];
      expect(n.wordIds).toContain(w.id);
      expect(n.wordIds).toContain(hz(w.stall!.measure).id);
    }
    const f = makeOrder(10, MENU, mulberry32(4), 'family');
    expect(f.wordIds).toContain('yao');
    const g = makeOrder(6, MENU, mulberry32(5), 'greeting');
    expect(g.wordIds.length).toBeGreaterThan(0);
    const p = makeOrder(6, MENU, mulberry32(6), 'paying');
    if (p.kind === 'paying') expect(p.wordIds).toContain('kuai_money');
    for (let s = 0; s < 100; s++) for (const k of KINDS) {
      const o = makeOrder(12, MENU, mulberry32(s), k);
      expect(new Set(o.wordIds).size).toBe(o.wordIds.length);
      for (const id of o.wordIds) expect(WORD_BY_ID[id]).toBeTruthy();
    }
  });

  test('a one-item menu still produces a valid order for every kind', () => {
    for (const k of KINDS) for (let s = 0; s < 30; s++) {
      const o = makeOrder(12, [MIAN], mulberry32(s), k);
      expect(KINDS).toContain(o.kind);
      if (k === 'negated') expect(o.kind).toBe('plain');
      if (o.kind !== 'greeting') {
        expect(o.lines.length).toBeGreaterThan(0);
        expect(o.total).toBe(priceTotal(o.lines));
        expect(trayMatches(o, o.lines)).toBe(true);
      }
    }
  });

  test('default kind comes from the unlocked kinds and inputs are not mutated', () => {
    const menu = MENU.slice(); const copy = JSON.stringify(menu);
    const seen = new Set<string>();
    for (let s = 0; s < 400; s++) seen.add(makeOrder(5, menu, mulberry32(s)).kind);
    expect([...seen].sort()).toEqual(['greeting', 'paying', 'plain']);
    expect(JSON.stringify(menu)).toBe(copy);
  });

  test('same seed gives the same order', () => {
    expect(makeOrder(11, MENU, mulberry32(9))).toEqual(makeOrder(11, MENU, mulberry32(9)));
  });

  test('lineSum helper sanity (qty >= 1)', () => {
    const o = makeOrder(11, MENU, mulberry32(2), 'plain');
    expect(lineSum(o)).toBeGreaterThanOrEqual(1);
  });
  test('maxItems: an order never has more items than the tray holds, and stays consistent', () => {
    for (const kind of KINDS) {
      for (let seed = 0; seed < 150; seed++) {
        for (const max of [1, 2, 3, 6]) {
          const o = makeOrder(11, MENU, mulberry32(seed), kind, max);
          if (kind === 'greeting') continue;
          expect(lineSum(o)).toBeLessThanOrEqual(max);
          expect(o.lines.length).toBeGreaterThanOrEqual(1);
          for (const l of o.lines) expect(l.qty).toBeGreaterThanOrEqual(1);
          expect(o.total).toBe(priceTotal(o.lines));
          for (const l of o.lines) {
            expect(o.wordIds).toContain(l.wordId);
            expect(o.text).toContain(WORD_BY_ID[l.wordId].hanzi);
          }
          if (kind === 'plain' || kind === 'paying') expect(o.text).toBe(plainText(o.lines, MENU));
        }
      }
    }
  });

  test('maxItems: omitted leaves orders unchanged', () => {
    expect(makeOrder(11, MENU, mulberry32(4), 'plain')).toEqual(makeOrder(11, MENU, mulberry32(4), 'plain', undefined));
  });

  test('maxItems 1 trims a big order to one line of one', () => {
    let trimmed = 0;
    for (let seed = 0; seed < 100; seed++) {
      const o = makeOrder(11, MENU, mulberry32(seed), 'plain', 1);
      expect(o.lines).toHaveLength(1); expect(o.lines[0].qty).toBe(1); trimmed++;
    }
    expect(trimmed).toBe(100);
  });

  test('negated sentence uses citation tones: bù yào', () => {
    const o = makeOrder(11, MENU, mulberry32(3), 'negated');
    expect(o.pinyin).toContain('bù yào');
    expect(o.pinyin).not.toContain('bú');
  });
});
