import { describe, expect, test } from 'vitest';
import { WORDS } from '../../src/core/words';
import { mulberry32 } from '../../src/core/picker';
import { newSave } from '../../src/core/progress';
import type { Word } from '../../src/core/types';
import { makeOrder, changeDue, orderTotal, type Order } from '../../src/games/stall/orders';
import {
  configFor, startDay, tickDay, addToTray, removeFromTray, serve, giveChange, reply, setClock,
  type DayConfig, type DayState,
} from '../../src/games/stall/day';

const hz = (h: string) => WORDS.find(w => w.hanzi === h)!;
const MIAN = hz('面'), CHA = hz('茶');
const MENU: Word[] = WORDS.filter(w => w.stall).slice(0, 4);
const rng = () => mulberry32(1);
const cfg = (day: number, over: Partial<DayConfig> = {}): DayConfig =>
  ({ day, menu: MENU, patienceMs: 20_000, traySize: 6, rush: false, ...over });

/** A state with a hand-built order in front of the player. */
function with_(c: DayConfig, order: Order, over: Partial<DayState> = {}): DayState {
  const s = startDay({ ...c, forceKind: 'plain' }, rng());
  return {
    ...s, order, tray: [], attempt: 1, patienceLeft: c.patienceMs, showPinyin: false,
    phase: order.kind === 'greeting' ? 'reply' : 'order',
    clockHour: order.kind === 'timed' ? 12 : null, ...over,
  };
}
const plainOrder = (lines = [{ wordId: MIAN.id, qty: 2 }, { wordId: CHA.id, qty: 1 }]): Order => ({
  kind: 'plain', lines, text: '', pinyin: '', wordIds: ['x'], total: orderTotal(lines, MENU),
});
const fill = (s: DayState, c: DayConfig, order: Order): DayState => {
  for (const l of order.lines) for (let i = 0; i < l.qty; i++) s = addToTray(s, l.wordId, c);
  return s;
};
const wrongTray = (s: DayState, c: DayConfig): DayState => addToTray(s, hz('包子').id, c);

describe('day', () => {
  test('customers per day', () => {
    expect(startDay(cfg(1), rng()).customersLeft).toBe(6);
    expect(startDay(cfg(9), rng()).customersLeft).toBe(10);
    expect(startDay(cfg(30), rng()).customersLeft).toBe(10);
  });

  test('startDay presents the first customer', () => {
    const s = startDay(cfg(1), rng());
    expect(s.phase).toBe('order'); expect(s.order).not.toBeNull();
    expect(s.patienceLeft).toBe(20_000); expect(s.attempt).toBe(1); expect(s.tray).toEqual([]);
    expect(s.showPinyin).toBe(false); expect(s.clockHour).toBeNull();
  });

  test('right first time pays total plus tip scaled by patience', () => {
    const c = cfg(1), o = plainOrder();
    expect(o.total).toBe(19);
    let s = fill(with_(c, o, { patienceLeft: 10_000 }), c, o);
    const r = serve(s, c, rng());
    expect(r.events).toEqual([{ type: 'served', wordIds: ['x'], firstTry: true, pay: 24 }]);
    expect(r.state.earned).toBe(24); expect(r.state.served).toBe(1);
    expect(r.state.phase).toBe('gap'); expect(r.state.customersLeft).toBe(5);
  });

  test('wrong then right pays half with no tip and shows pinyin', () => {
    const c = cfg(1), o = plainOrder();
    let s = wrongTray(with_(c, o), c);
    const w = serve(s, c, rng());
    expect(w.events).toEqual([{ type: 'retry', wordIds: ['x'] }]);
    expect(w.state.attempt).toBe(2); expect(w.state.showPinyin).toBe(true);
    expect(w.state.patienceLeft).toBe(10_000); expect(w.state.phase).toBe('order');
    let t = w.state;
    t = tickDay(t, 100, c, rng()).state; // let the input lock pass
    t = tickDay(t, 100, c, rng()).state; t = tickDay(t, 100, c, rng()).state; t = tickDay(t, 100, c, rng()).state;
    for (const l of t.tray.slice()) for (let i = 0; i < l.qty; i++) t = removeFromTray(t, l.wordId);
    t = fill(t, c, o);
    const r = serve(t, c, rng());
    expect(r.events).toEqual([{ type: 'served', wordIds: ['x'], firstTry: false, pay: 9 }]);
    expect(r.state.earned).toBe(9);
  });

  test('wrong twice loses the customer; three lost ends the day and keeps earnings', () => {
    const c = cfg(5);
    let s = { ...startDay(c, rng()), earned: 30 };
    const o = plainOrder();
    s = { ...s, order: o, phase: 'order' };
    const events: unknown[] = [];
    for (let lost = 1; lost <= 3; lost++) {
      s = { ...s, order: o, phase: 'order', attempt: 1, tray: [], lockMs: 0 };
      s = wrongTray(s, c);
      let r = serve(s, c, rng()); s = { ...r.state, lockMs: 0 };
      expect(r.events[0].type).toBe('retry');
      r = serve(s, c, rng()); s = r.state;
      events.push(...r.events);
      expect(s.lost).toBe(lost);
      expect(r.events[0]).toEqual({ type: 'left', wordIds: ['x'] });
      if (lost < 3) { expect(s.phase).toBe('gap'); expect(r.events).toHaveLength(1); }
    }
    expect(s.phase).toBe('over');
    expect(events[events.length - 1]).toEqual({ type: 'dayOver', earned: 30, served: 0, lost: 3 });
    expect(s.earned).toBe(30);
    const after = tickDay(s, 100, c, rng());
    expect(after.events).toEqual([]); expect(after.state.phase).toBe('over');
  });

  test('patience running out loses the customer', () => {
    const c = cfg(1);
    let s: DayState = { ...startDay(c, rng()), patienceLeft: 150 };
    let r = tickDay(s, 100, c, rng());
    expect(r.events).toEqual([]); expect(r.state.patienceLeft).toBe(50);
    r = tickDay(r.state, 100, c, rng());
    expect(r.events).toHaveLength(1); expect(r.events[0].type).toBe('left');
    expect(r.state.lost).toBe(1); expect(r.state.phase).toBe('gap'); expect(r.state.customersLeft).toBe(5);
  });

  test('gap lasts 400 ms, then the next customer arrives with pinyin reset', () => {
    const c = cfg(1), o = plainOrder();
    const s0 = fill(with_(c, o), c, o);
    let s = { ...serve(s0, c, rng()).state, showPinyin: true };
    for (let i = 0; i < 3; i++) { s = tickDay(s, 100, c, rng()).state; expect(s.phase).toBe('gap'); expect(s.order).toBeNull(); }
    s = tickDay(s, 100, c, rng()).state;
    expect(s.phase).toBe('order'); expect(s.order).not.toBeNull();
    expect(s.showPinyin).toBe(false); expect(s.attempt).toBe(1); expect(s.patienceLeft).toBe(20_000);
  });

  test('serve twice in the same frame records one result', () => {
    const c = cfg(1), o = plainOrder();
    const s = fill(with_(c, o), c, o);
    const a = serve(s, c, rng());
    const b = serve(a.state, c, rng());
    expect(a.events).toHaveLength(1); expect(b.events).toEqual([]);
    expect(b.state).toEqual(a.state); expect(b.state.served).toBe(1);
  });

  test('a wrong serve followed at once by another does not lose the customer', () => {
    const c = cfg(1), o = plainOrder();
    const s = wrongTray(with_(c, o), c);
    const a = serve(s, c, rng());
    const b = serve(a.state, c, rng());
    expect(a.events[0].type).toBe('retry'); expect(b.events).toEqual([]); expect(b.state.lost).toBe(0);
  });

  test('a 5-minute tick costs no more patience than 100ms', () => {
    const c = cfg(1);
    const s = startDay(c, rng());
    const big = tickDay(s, 300_000, c, rng()).state;
    const small = tickDay(s, 100, c, rng()).state;
    expect(big.patienceLeft).toBe(small.patienceLeft); expect(big.patienceLeft).toBe(19_900);
    expect(tickDay(s, -50, c, rng()).state.patienceLeft).toBe(20_000);
  });

  test('tray cannot exceed its size; upgrades add two', () => {
    let c = cfg(1); let s = startDay(c, rng());
    for (let i = 0; i < 10; i++) s = addToTray(s, MIAN.id, c);
    expect(s.tray).toEqual([{ wordId: MIAN.id, qty: 6 }]);
    const save = newSave(); save.stall.upgrades.tray = 2;
    c = configFor(save, false); expect(c.traySize).toBe(10);
    s = startDay(c, rng());
    for (let i = 0; i < 20; i++) s = addToTray(s, CHA.id, c);
    expect(s.tray).toEqual([{ wordId: CHA.id, qty: 10 }]);
  });

  test('generated orders always fit the tray', () => {
    const c = cfg(11);
    let checked = 0;
    for (let seed = 0; seed < 40; seed++) {
      const r = mulberry32(seed);
      let s = startDay(c, r);
      for (let i = 0; i < 8; i++) {
        expect(s.order).not.toBeNull();
        expect(s.order!.lines.reduce((n, l) => n + l.qty, 0)).toBeLessThanOrEqual(c.traySize);
        checked++;
        // make the customer leave without ending the day, then wait out the gap
        s = { ...s, lost: 0, customersLeft: 10, patienceLeft: 1 };
        s = tickDay(s, 100, c, r).state;
        s = { ...s, lost: 0 };
        for (let k = 0; k < 4; k++) s = tickDay(s, 100, c, r).state;
      }
    }
    expect(checked).toBe(320);
  });

  test('removeFromTray lowers then drops a line, and never mutates', () => {
    const c = cfg(1);
    let s = addToTray(addToTray(startDay(c, rng()), MIAN.id, c), MIAN.id, c);
    const before = JSON.stringify(s);
    const t = removeFromTray(s, MIAN.id);
    expect(t.tray).toEqual([{ wordId: MIAN.id, qty: 1 }]);
    expect(removeFromTray(t, MIAN.id).tray).toEqual([]);
    expect(removeFromTray(t, CHA.id)).toEqual(t);
    expect(JSON.stringify(s)).toBe(before);
  });

  test('paying customer: correct tray then correct change pays; wrong change is a wrong attempt', () => {
    const c = cfg(3);
    const lines = [{ wordId: MIAN.id, qty: 1 }];
    const o: Order = { ...plainOrder(lines), kind: 'paying', paid: 10 };
    expect(changeDue(o)).toBe(2);
    const s = fill(with_(c, o), c, o);
    const a = serve(s, c, rng());
    expect(a.events).toEqual([]); expect(a.state.phase).toBe('change');
    const wrong = giveChange(a.state, 5, c, rng());
    expect(wrong.events[0].type).toBe('retry'); expect(wrong.state.phase).toBe('change');
    expect(wrong.state.attempt).toBe(2); expect(wrong.state.showPinyin).toBe(true);
    const ok = giveChange({ ...wrong.state, lockMs: 0 }, 2, c, rng());
    expect(ok.events).toEqual([{ type: 'served', wordIds: ['x'], firstTry: false, pay: 4 }]);
    // first-try path
    const f = giveChange(a.state, 2, c, rng());
    expect(f.events[0]).toMatchObject({ type: 'served', firstTry: true, pay: 8 + Math.round(8 * 0.5 * 1) });
  });

  test('giveChange outside the change phase is a no-op', () => {
    const c = cfg(3), s = startDay(c, rng());
    const r = giveChange(s, 2, c, rng());
    expect(r.events).toEqual([]); expect(r.state).toEqual(s);
  });

  test('timed customer must have the clock at readyAt', () => {
    const c = cfg(11);
    const lines = [{ wordId: CHA.id, qty: 1 }];
    const o: Order = { ...plainOrder(lines), kind: 'timed', readyAt: 7 };
    let s = with_(c, o);
    expect(s.clockHour).toBe(12);
    s = fill(s, c, o);
    const a = serve(s, c, rng());
    expect(a.events).toEqual([]); expect(a.state.phase).toBe('wait');
    expect(setClock(a.state, 0).clockHour).toBe(1);
    expect(setClock(a.state, 99).clockHour).toBe(12);
    const wrong = serve(setClock(a.state, 6), c, rng());
    expect(wrong.events[0].type).toBe('retry'); expect(wrong.state.phase).toBe('wait');
    const ok = serve(setClock({ ...wrong.state, lockMs: 0 }, 7), c, rng());
    expect(ok.events[0]).toMatchObject({ type: 'served', firstTry: false, pay: 1 });
    const first = serve(setClock(a.state, 7), c, rng());
    expect(first.events[0]).toMatchObject({ type: 'served', firstTry: true });
  });

  test('timed customer with a wrong tray in the order phase is a wrong attempt', () => {
    const c = cfg(11);
    const o: Order = { ...plainOrder([{ wordId: CHA.id, qty: 1 }]), kind: 'timed', readyAt: 7 };
    const r = serve(wrongTray(with_(c, o), c), c, rng());
    expect(r.events[0].type).toBe('retry'); expect(r.state.phase).toBe('order');
  });

  test('setClock is a no-op for non-timed orders', () => {
    const c = cfg(1), s = startDay(c, rng());
    expect(setClock(s, 5)).toEqual(s);
  });

  test('greeting customer is answered with reply and pays a 2 coin tip', () => {
    const c = cfg(5);
    const o = makeOrder(5, MENU, mulberry32(3), 'greeting');
    const s = with_(c, o);
    expect(s.phase).toBe('reply');
    const ok = reply(s, o.reply!.answer, c, rng());
    expect(ok.events).toEqual([{ type: 'served', wordIds: o.wordIds, firstTry: true, pay: 2 }]);
    expect(ok.state.earned).toBe(2);
    const bad = reply(s, o.reply!.options.find(x => x !== o.reply!.answer)!, c, rng());
    expect(bad.events).toEqual([{ type: 'retry', wordIds: o.wordIds }]);
    expect(bad.state.phase).toBe('reply');
    const twice = reply({ ...bad.state, lockMs: 0 }, 'nonsense', c, rng());
    expect(twice.events[0].type).toBe('left');
    expect(serve(s, c, rng()).events).toEqual([]);
  });

  test('forceKind makes every customer of that kind', () => {
    const c = cfg(11, { forceKind: 'greeting' });
    expect(startDay(c, rng()).order!.kind).toBe('greeting');
    expect(startDay(cfg(11, { forceKind: 'timed' }), rng()).clockHour).toBe(12);
  });

  test('rush is endless: only three lost ends it, earned is the score', () => {
    const c = cfg(1, { rush: true, patienceMs: 9000 });
    let s = startDay(c, rng());
    expect(s.customersLeft).toBe(Infinity);
    const o = plainOrder();
    for (let i = 0; i < 25; i++) {
      s = { ...s, order: o, phase: 'order', tray: [], attempt: 1 };
      const r = serve(fill(s, c, o), c, rng());
      expect(r.events.some(e => e.type === 'dayOver')).toBe(false);
      s = r.state;
    }
    expect(s.served).toBe(25); expect(s.customersLeft).toBe(Infinity);
    const earned = s.earned;
    let ev: string[] = [];
    for (let i = 0; i < 3; i++) {
      s = { ...s, order: o, phase: 'order', patienceLeft: 1, tray: [] };
      const r = tickDay(s, 100, c, rng()); s = r.state; ev = r.events.map(e => e.type);
    }
    expect(ev).toEqual(['left', 'dayOver']); expect(s.phase).toBe('over'); expect(s.earned).toBe(earned);
  });

  test('last customer served ends a normal day', () => {
    const c = cfg(1);
    const o = plainOrder();
    let s: DayState = { ...with_(c, o), customersLeft: 1 };
    const r = serve(fill(s, c, o), c, rng());
    expect(r.events.map(e => e.type)).toEqual(['served', 'dayOver']);
    expect(r.state.phase).toBe('over');
    expect(r.events[1]).toEqual({ type: 'dayOver', earned: r.state.earned, served: 1, lost: 0 });
  });

  test('introduce: first customers each order exactly one of one queued item, in order, then ordinary ones', () => {
    const jz = hz('饺子'), tang = hz('汤');
    const c = cfg(1, { introduce: [jz.id, tang.id], menu: [...MENU, jz, tang], forceKind: 'greeting' });
    for (let seed = 0; seed < 20; seed++) {
      let s = startDay(c, mulberry32(seed));
      expect(s.order!.kind).toBe('plain');
      expect(s.order!.lines).toEqual([{ wordId: jz.id, qty: 1 }]);
      s = { ...s, order: s.order, phase: 'gap', gapMs: 0 };
      s = tickDay(s, 100, c, mulberry32(seed)).state;
      expect(s.order!.lines).toEqual([{ wordId: tang.id, qty: 1 }]);
      s = tickDay({ ...s, phase: 'gap', gapMs: 0, order: null }, 100, c, mulberry32(seed)).state;
      expect(s.order!.kind).toBe('greeting'); // forceKind applies once the introductions are done
    }
  });

  test('introduce: capped by the number of customers and ignored in rush', () => {
    const many = WORDS.filter(w => w.stall).slice(0, 12);
    const c = cfg(1, { introduce: many.map(w => w.id), menu: many });
    expect(startDay(c, rng()).intro).toHaveLength(5); // 6 customers, first already presented
    expect(startDay({ ...c, rush: true }, rng()).order!.lines.length).toBeGreaterThan(0);
    expect(startDay({ ...c, rush: true }, rng()).intro).toEqual([]);
  });

  test('functions do not mutate their inputs', () => {
    const c = cfg(1), o = plainOrder();
    const s = fill(with_(c, o), c, o);
    const snap = JSON.stringify(s), csnap = JSON.stringify(c);
    serve(s, c, rng()); tickDay(s, 100, c, rng()); addToTray(s, MIAN.id, c); setClock(s, 3);
    expect(JSON.stringify(s)).toBe(snap); expect(JSON.stringify(c)).toBe(csnap);
  });
});

describe('configFor', () => {
  test('defaults from a new save', () => {
    const save = newSave();
    const c = configFor(save, false);
    expect(c.day).toBe(1); expect(c.patienceMs).toBe(20_000); expect(c.traySize).toBe(6);
    expect(c.rush).toBe(false); expect(c.menu.map(w => w.id)).toEqual(save.stall.menu);
    expect(c.introduce).toBeUndefined();
  });
  test('rush patience and upgrades', () => {
    const save = newSave(); save.stall.upgrades = { patience: 3, tray: 1 };
    expect(configFor(save, true)).toMatchObject({ rush: true, patienceMs: 18_000, traySize: 8 });
    expect(configFor(save, false).patienceMs).toBe(29_000);
  });
  test('unknown and non-stall menu ids are skipped; empty falls back to the default menu', () => {
    const save = newSave();
    const notStall = WORDS.find(w => !w.stall)!.id;
    const s1 = { ...save, stall: { ...save.stall, menu: ['nope', notStall, 'mian'] } };
    expect(configFor(s1, false).menu.map(w => w.id)).toEqual(['mian']);
    const s2 = { ...save, stall: { ...save.stall, menu: ['nope', notStall] } };
    expect(configFor(s2, false).menu.map(w => w.id)).toEqual(newSave().stall.menu);
  });
  test('introduce comes from stall.toIntroduce, only for menu items, never in rush', () => {
    const save = newSave(); save.stall.toIntroduce = ['mian', 'nope', 'jiaozi'];
    expect(configFor(save, false).introduce).toEqual(['mian']);
    expect(configFor(save, true).introduce).toBeUndefined();
    save.stall.menu = [...save.stall.menu, 'jiaozi'];
    expect(configFor(save, false).introduce).toEqual(['mian', 'jiaozi']);
  });
});
