import type { Save, Word } from '../../core/types';
import { newSave } from '../../core/progress';
import { WORD_BY_ID } from '../../core/words';
import type { Rng } from '../../core/rng';
import { makeOrder, trayMatches, changeDue, type CustomerKind, type Line, type Order } from './orders';

export interface DayConfig {
  day: number; menu: Word[]; patienceMs: number; traySize: number; rush: boolean;
  /** Word ids queued for introduction: the day's first customers each order exactly one of one item, in order. */
  introduce?: string[];
  /** Test aid / view test hook: every customer is of this kind. */
  forceKind?: CustomerKind;
}

export type DayEvent =
  | { type: 'served'; wordIds: string[]; firstTry: boolean; pay: number }
  | { type: 'retry'; wordIds: string[] }
  | { type: 'left'; wordIds: string[] }
  | { type: 'dayOver'; earned: number; served: number; lost: number };

export interface DayState {
  order: Order | null;
  phase: 'order' | 'change' | 'reply' | 'wait' | 'gap' | 'over';
  patienceLeft: number; attempt: 1 | 2; tray: Line[]; clockHour: number | null;
  customersLeft: number;   // customers not yet finished, the current one included; Infinity in rush
  served: number; lost: number; earned: number; showPinyin: boolean;
  intro: string[];         // queued introductions not yet presented
  gapMs: number;           // time left before the next customer arrives (phase 'gap')
  lockMs: number;          // short input lock after a wrong attempt, so a double tap counts once
}

const GAP_MS = 400;
const LOCK_MS = 300;
const MAX_DT = 100;
const MAX_LOST = 3;
const GREETING_TIP = 2;
const DEFAULT_PATIENCE = 20_000, RUSH_PATIENCE = 9000, PATIENCE_STEP = 3000;
const BASE_TRAY = 6, TRAY_STEP = 2;

export function configFor(save: Save, rush: boolean): DayConfig {
  let menu = save.stall.menu.map(id => WORD_BY_ID[id]).filter((w): w is Word => !!w && !!w.stall);
  if (menu.length === 0) {
    menu = newSave().stall.menu.map(id => WORD_BY_ID[id]).filter((w): w is Word => !!w && !!w.stall);
  }
  const cfg: DayConfig = {
    day: save.stall.day, menu,
    patienceMs: (rush ? RUSH_PATIENCE : DEFAULT_PATIENCE) + PATIENCE_STEP * save.stall.upgrades.patience,
    traySize: BASE_TRAY + TRAY_STEP * save.stall.upgrades.tray,
    rush,
  };
  const queued = (save.stall.toIntroduce ?? []).filter(id => menu.some(w => w.id === id));
  if (!rush && queued.length > 0) cfg.introduce = queued;
  return cfg;
}

const customersFor = (cfg: DayConfig): number => (cfg.rush ? Infinity : Math.min(10, 5 + cfg.day));

function newCustomer(s: DayState, cfg: DayConfig, rng: Rng): DayState {
  const intro = s.intro.length > 0 ? cfg.menu.find(w => w.id === s.intro[0]) : undefined;
  const order = intro
    ? makeOrder(cfg.day, [intro], rng, 'plain', 1)
    : makeOrder(cfg.day, cfg.menu, rng, cfg.forceKind, cfg.traySize);
  return {
    ...s, order, intro: s.intro.slice(1), phase: order.kind === 'greeting' ? 'reply' : 'order',
    patienceLeft: cfg.patienceMs, attempt: 1, tray: [],
    clockHour: order.kind === 'timed' ? 12 : null, showPinyin: false, gapMs: 0, lockMs: 0,
  };
}

export function startDay(cfg: DayConfig, rng: Rng): DayState {
  const blank: DayState = {
    order: null, phase: 'gap', patienceLeft: cfg.patienceMs, attempt: 1, tray: [], clockHour: null,
    customersLeft: customersFor(cfg), served: 0, lost: 0, earned: 0, showPinyin: false, gapMs: 0, lockMs: 0,
    intro: cfg.rush ? [] : (cfg.introduce ?? []).slice(0, customersFor(cfg)),
  };
  return newCustomer(blank, cfg, rng);
}

const ACTIVE: DayState['phase'][] = ['order', 'change', 'reply', 'wait'];

/** The customer is done (served or gone): count them, then wait out the gap or end the day. */
function finish(s: DayState, events: DayEvent[]): DayState {
  const next: DayState = {
    ...s, order: null, tray: [], clockHour: null, customersLeft: s.customersLeft - 1, gapMs: GAP_MS, phase: 'gap',
  };
  if (next.lost >= MAX_LOST || next.customersLeft <= 0) {
    events.push({ type: 'dayOver', earned: next.earned, served: next.served, lost: next.lost });
    return { ...next, phase: 'over', gapMs: 0 };
  }
  return next;
}

function succeed(s: DayState, pay: number, firstTry: boolean): { state: DayState; events: DayEvent[] } {
  const events: DayEvent[] = [{ type: 'served', wordIds: s.order!.wordIds, firstTry, pay }];
  return { state: finish({ ...s, served: s.served + 1, earned: s.earned + pay }, events), events };
}

function leave(s: DayState): { state: DayState; events: DayEvent[] } {
  const events: DayEvent[] = [{ type: 'left', wordIds: s.order!.wordIds }];
  return { state: finish({ ...s, lost: s.lost + 1 }, events), events };
}

/** A wrong tray, change, reply or clock: first time a retry, second time the customer leaves. */
function wrong(s: DayState, cfg: DayConfig): { state: DayState; events: DayEvent[] } {
  if (s.attempt === 2) return leave(s);
  return {
    state: { ...s, attempt: 2, showPinyin: true, patienceLeft: cfg.patienceMs / 2, lockMs: LOCK_MS },
    events: [{ type: 'retry', wordIds: s.order!.wordIds }],
  };
}

const none = (s: DayState) => ({ state: s, events: [] as DayEvent[] });
const ready = (s: DayState): boolean => s.order !== null && s.lockMs <= 0;

/** Full pay for a first-try success (price plus a tip that shrinks as patience runs down), half on a second try. */
function payFor(s: DayState, cfg: DayConfig): number {
  const total = s.order!.total;
  if (s.attempt === 2) return Math.floor(total / 2);
  return total + Math.round(total * 0.5 * (s.patienceLeft / cfg.patienceMs));
}

export function tickDay(s: DayState, dtMs: number, cfg: DayConfig, rng: Rng): { state: DayState; events: DayEvent[] } {
  if (s.phase === 'over') return none(s);
  const dt = Math.min(MAX_DT, Math.max(0, dtMs));
  if (s.phase === 'gap') {
    const gapMs = s.gapMs - dt;
    return none(gapMs > 0 ? { ...s, gapMs } : newCustomer(s, cfg, rng));
  }
  if (!ACTIVE.includes(s.phase) || !s.order) return none(s);
  const patienceLeft = s.patienceLeft - dt;
  const next = { ...s, patienceLeft: Math.max(0, patienceLeft), lockMs: Math.max(0, s.lockMs - dt) };
  return patienceLeft <= 0 ? leave(next) : none(next);
}

export function addToTray(s: DayState, wordId: string, cfg: DayConfig): DayState {
  if (s.phase !== 'order') return s;
  if (s.tray.reduce((n, l) => n + l.qty, 0) >= cfg.traySize) return s;
  const has = s.tray.some(l => l.wordId === wordId);
  const tray = has
    ? s.tray.map(l => (l.wordId === wordId ? { ...l, qty: l.qty + 1 } : l))
    : [...s.tray, { wordId, qty: 1 }];
  return { ...s, tray };
}

export function removeFromTray(s: DayState, wordId: string): DayState {
  if (s.phase !== 'order' || !s.tray.some(l => l.wordId === wordId)) return s;
  const tray = s.tray.flatMap(l => (l.wordId !== wordId ? [l] : l.qty > 1 ? [{ ...l, qty: l.qty - 1 }] : []));
  return { ...s, tray };
}

export function setClock(s: DayState, hour: number): DayState {
  if (s.order?.kind !== 'timed' || (s.phase !== 'order' && s.phase !== 'wait')) return s;
  return { ...s, clockHour: Math.min(12, Math.max(1, Math.round(hour))) };
}

export function serve(s: DayState, cfg: DayConfig, _rng: Rng): { state: DayState; events: DayEvent[] } {
  if ((s.phase !== 'order' && s.phase !== 'wait') || !ready(s)) return none(s);
  const order = s.order!;
  if (s.phase === 'order') {
    if (!trayMatches(order, s.tray)) return wrong(s, cfg);
    if (order.kind === 'paying') return none({ ...s, phase: 'change' });
    if (order.kind === 'timed') return none({ ...s, phase: 'wait' });
    return succeed(s, payFor(s, cfg), s.attempt === 1);
  }
  // phase 'wait': the clock must show the ready hour
  if (s.clockHour !== order.readyAt) return wrong(s, cfg);
  return succeed(s, payFor(s, cfg), s.attempt === 1);
}

export function giveChange(s: DayState, amount: number, cfg: DayConfig, _rng: Rng): { state: DayState; events: DayEvent[] } {
  if (s.phase !== 'change' || !ready(s)) return none(s);
  if (amount !== changeDue(s.order!)) return wrong(s, cfg);
  return succeed(s, payFor(s, cfg), s.attempt === 1);
}

export function reply(s: DayState, option: string, cfg: DayConfig, _rng: Rng): { state: DayState; events: DayEvent[] } {
  if (s.phase !== 'reply' || !ready(s)) return none(s);
  if (option !== s.order!.reply?.answer) return wrong(s, cfg);
  return succeed(s, GREETING_TIP, s.attempt === 1);
}
