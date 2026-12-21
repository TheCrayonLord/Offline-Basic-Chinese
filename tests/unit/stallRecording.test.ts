import { describe, expect, test } from 'vitest';
import { mulberry32 } from '../../src/core/picker';
import { newSave, openWord, record } from '../../src/core/progress';
import { WORDS } from '../../src/core/words';
import { startDay, type DayState } from '../../src/games/stall/day';
import { makeOrder, type Order } from '../../src/games/stall/orders';
import { missedIds, recordable } from '../../src/games/stall/recording';

const id = (h: string) => WORDS.find(w => w.hanzi === h)!.id;
const MIAN = WORDS.find(w => w.hanzi === '面')!;
const T = 1_800_000_000_000;

function at(order: Order, phase: DayState['phase']): DayState {
  const s = startDay({ day: 12, menu: [MIAN], patienceMs: 20_000, traySize: 6, rush: false, forceKind: 'plain' }, mulberry32(1));
  return { ...s, order, phase };
}

describe('stall recording', () => {
  test('recordable keeps open words that are met or from sets 1-3', () => {
    const late = WORDS.find(w => w.set === 9)!;
    const early = WORDS.find(w => w.set === 2)!;
    const s = newSave();
    expect(recordable(s, [early.id, late.id, 'not_a_word'])).toEqual([early.id]);
    const opened = openWord(s, late.id);
    expect(recordable(opened, [late.id])).toEqual([]);                       // open but never met: not tested cold
    expect(recordable(record(opened, late.id, true, T), [late.id])).toEqual([late.id]);
    expect(recordable(record(s, late.id, true, T), [late.id])).toEqual([]);  // met but its set is closed
  });

  test('a wrong tray is about the food; wrong change about the amount; wrong clock about the hour', () => {
    const lines = [{ wordId: MIAN.id, qty: 3 }];
    const base = makeOrder(12, [MIAN], mulberry32(1), 'plain');
    const paying: Order = { ...base, kind: 'paying', lines, total: 8, paid: 10 };
    expect(missedIds(at(paying, 'order'))).toEqual([MIAN.id]);
    expect(missedIds(at(paying, 'change'))).toEqual([id('两'), id('块')]);
    const timed: Order = { ...base, kind: 'timed', lines, readyAt: 7 };
    expect(missedIds(at(timed, 'wait'))).toEqual([id('七'), id('点')]);
    expect(missedIds(at(timed, 'wait'))).not.toContain(MIAN.id);
    const greet = makeOrder(12, [MIAN], mulberry32(1), 'greeting');
    expect(missedIds(at(greet, 'reply'))).toEqual(greet.wordIds);
    expect(missedIds({ ...at(base, 'gap'), order: null })).toEqual([]);
  });
});
