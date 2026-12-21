import { describe, expect, test } from 'vitest';
import { WORDS } from '../../src/core/words';
import { newSave, isOpen } from '../../src/core/progress';
import { configFor } from '../../src/games/stall/day';
import type { Save } from '../../src/core/types';
import { shopItems, buy, consumeIntroduced, consumeIntroduction } from '../../src/games/stall/shop';

const rich = (n = 1000): Save => ({ ...newSave(), coins: n });
const words = (s: Save) => shopItems(s).filter(i => i.kind === 'word');

describe('shop', () => {
  test('word items: stall words not on the menu, open or next set, at most 4, lowest set first', () => {
    const s = newSave();
    const items = words(s);
    expect(items.length).toBeLessThanOrEqual(4); expect(items.length).toBeGreaterThan(0);
    const maxOpen = Math.max(...s.openSets);
    const sets = items.map(i => WORDS.find(w => w.id === i.wordId)!.set);
    expect(sets).toEqual([...sets].sort((a, b) => a - b));
    for (const i of items) {
      const w = WORDS.find(x => x.id === i.wordId)!;
      expect(w.stall).toBeTruthy(); expect(s.stall.menu).not.toContain(w.id);
      expect(isOpen(s, w) || w.set <= maxOpen + 1).toBe(true);
      expect(i.cost).toBe(10 + 5 * s.stall.menu.length);
      expect(i.label).toContain(w.hanzi); expect(i.label).toContain(w.english);
    }
    // no stall word of set > maxOpen+1 is offered
    expect(sets.every(x => x <= maxOpen + 1)).toBe(true);
  });

  test('an early-opened word from a far set is offered', () => {
    let s = newSave();
    const far = WORDS.find(w => w.stall && w.set > 6)!;
    s = { ...s, earlyWords: [far.id] };
    const all = shopItems(s).filter(i => i.kind === 'word').map(i => i.wordId);
    // lowest sets come first, capped at 4, so the far word may be cut; open sets 1-3 exhaust quickly
    const bigMenu = { ...s, stall: { ...s.stall, menu: WORDS.filter(w => w.stall && w.set <= 4).map(w => w.id) } };
    expect(words(bigMenu).map(i => i.wordId)).toContain(far.id);
    expect(all.length).toBeLessThanOrEqual(4);
  });

  test('buying a word deducts coins, adds it to the menu and opens it', () => {
    const s = rich(100);
    const item = words(s)[0];
    const t = buy(s, item.id);
    expect(t.coins).toBe(100 - item.cost);
    expect(t.stall.menu).toEqual([...s.stall.menu, item.wordId]);
    expect(t.earlyWords).toContain(item.wordId);
    expect(t.stall.toIntroduce).toEqual([item.wordId]);
    expect(words(t).map(i => i.wordId)).not.toContain(item.wordId);
    expect(words(t)[0].cost).toBe(10 + 5 * t.stall.menu.length);
    expect(s.stall.menu).toHaveLength(4); expect(s.coins).toBe(100); // input untouched
  });

  test('cannot buy without enough coins, or an unknown item', () => {
    const s = rich(5);
    const item = words(s)[0];
    expect(buy(s, item.id)).toBe(s);
    expect(buy(rich(), 'nope')).toEqual(rich());
    expect(buy({ ...s, coins: item.cost - 1 }, item.id).stall.menu).toEqual(s.stall.menu);
  });

  test('upgrade prices rise 40, 80, 120 then disappear', () => {
    let s = rich(1000);
    const costs: number[] = [];
    for (let i = 0; i < 4; i++) {
      const it = shopItems(s).find(x => x.kind === 'patience');
      if (!it) break;
      costs.push(it.cost); s = buy(s, it.id);
    }
    expect(costs).toEqual([40, 80, 120]);
    expect(s.stall.upgrades.patience).toBe(3); expect(s.coins).toBe(1000 - 240);
    expect(shopItems(s).some(x => x.kind === 'patience')).toBe(false);
  });

  test('tray upgrades cost 60 then 120 and stop at two', () => {
    let s = rich(1000);
    const costs: number[] = [];
    for (let i = 0; i < 3; i++) {
      const it = shopItems(s).find(x => x.kind === 'tray');
      if (!it) break;
      costs.push(it.cost); s = buy(s, it.id);
    }
    expect(costs).toEqual([60, 120]); expect(s.stall.upgrades.tray).toBe(2);
    expect(shopItems(s).some(x => x.kind === 'tray')).toBe(false);
  });

  test('upgrade cannot be bought without coins', () => {
    const s = rich(39);
    const it = shopItems(s).find(x => x.kind === 'patience')!;
    expect(buy(s, it.id)).toBe(s);
  });

  test('two purchases queue both words in order, without duplicates', () => {
    let s = rich(200);
    const a = words(s)[0]; s = buy(s, a.id);
    const b = words(s)[0]; s = buy(s, b.id);
    expect(s.stall.toIntroduce).toEqual([a.wordId, b.wordId]);
  });

  test('consumeIntroduced removes exactly what the day introduced, keeping later purchases', () => {
    let s = rich(300);
    const a = words(s)[0]; s = buy(s, a.id);
    const b = words(s)[0]; s = buy(s, b.id);
    const cfg = configFor(s, false);
    expect(cfg.introduce).toEqual([a.wordId, b.wordId]);
    const c = words(s)[0]; s = buy(s, c.id); // bought after the config was made
    const t = consumeIntroduced(s, cfg);
    expect(t.stall.toIntroduce).toEqual([c.wordId]);
    expect(s.stall.toIntroduce).toHaveLength(3); // input untouched
    expect('toIntroduce' in consumeIntroduced(t, configFor(t, false)).stall).toBe(false);
  });

  test('a rush config introduces nothing, so consuming it leaves the queue intact', () => {
    let s = rich(100); s = buy(s, words(s)[0].id);
    const rush = configFor(s, true);
    expect(rush.introduce).toBeUndefined();
    expect(consumeIntroduced(s, rush)).toBe(s);
    expect(consumeIntroduced(newSave(), configFor(newSave(), false))).toEqual(newSave());
  });
  test('consumeIntroduction takes one word off the queue, leaving the rest for later', () => {
    const s = newSave(); s.stall.toIntroduce = ['a', 'b'];
    const t = consumeIntroduction(s, 'a');
    expect(t.stall.toIntroduce).toEqual(['b']);
    expect(s.stall.toIntroduce).toEqual(['a', 'b']);
    expect('toIntroduce' in consumeIntroduction(t, 'b').stall).toBe(false);
    expect(consumeIntroduction(t, 'zzz')).toBe(t);
  });
});
