import type { Word } from '../../core/types';
import { WORDS } from '../../core/words';
import { numToHanzi, quantity } from '../../core/hanzi';
import { shuffle, type Rng } from '../../core/rng';

export type CustomerKind = 'plain' | 'paying' | 'greeting' | 'negated' | 'family' | 'timed';
export interface Line { wordId: string; qty: number }
export interface Order {
  kind: CustomerKind;
  lines: Line[];
  text: string;
  pinyin: string;
  wordIds: string[];
  total: number;
  paid?: number;
  reply?: { options: string[]; answer: string };
  readyAt?: number;
}

const UNLOCK: [number, CustomerKind][] = [
  [1, 'plain'], [3, 'paying'], [5, 'greeting'], [7, 'negated'], [9, 'family'], [11, 'timed'],
];
const NOTES = [10, 20, 50, 100];
const FAMILY = ['爸爸', '妈妈', '哥哥', '姐姐', '弟弟', '妹妹'];

// Pinyin for characters that may not be vocabulary words; used only when WORDS lacks them.
const FALLBACK_PINYIN: Record<string, string> = {
  零: 'líng', 一: 'yī', 二: 'èr', 两: 'liǎng', 三: 'sān', 四: 'sì', 五: 'wǔ', 六: 'liù', 七: 'qī',
  八: 'bā', 九: 'jiǔ', 十: 'shí', 碗: 'wǎn', 杯: 'bēi', 瓶: 'píng', 盘: 'pán', 个: 'gè',
  点: 'diǎn', 来: 'lái', 要: 'yào', 我: 'wǒ', 不: 'bù', 块: 'kuài',
};

const BY_HANZI = new Map<string, Word>();
for (const w of WORDS) if (!BY_HANZI.has(w.hanzi)) BY_HANZI.set(w.hanzi, w);

const pinyinOf = (hanzi: string): string => BY_HANZI.get(hanzi)?.pinyin ?? FALLBACK_PINYIN[hanzi] ?? '';

/** Pinyin for a number 0..99 written in hanzi (via per-character word pinyin). */
function numberPinyin(n: number, spoken2 = false): string {
  const h = spoken2 && n === 2 ? '两' : numToHanzi(n);
  return Array.from(h).map(pinyinOf).join(' ');
}

const quantityPinyin = (qty: number, measure: string): string =>
  `${numberPinyin(qty, true)} ${pinyinOf(measure)}`;

export function kindsForDay(day: number): CustomerKind[] {
  return UNLOCK.filter(([d]) => day >= d).map(([, k]) => k);
}

const pick = <T>(items: readonly T[], rng: Rng): T => items[Math.floor(rng() * items.length)];
const randInt = (lo: number, hi: number, rng: Rng): number => lo + Math.floor(rng() * (hi - lo + 1));

const lineText = (l: Line, menu: Word[]): string => {
  const w = menu.find(m => m.id === l.wordId)!;
  return quantity(l.qty, w.stall!.measure) + w.hanzi;
};
const linePinyin = (l: Line, menu: Word[]): string => {
  const w = menu.find(m => m.id === l.wordId)!;
  return `${quantityPinyin(l.qty, w.stall!.measure)} ${w.pinyin}`;
};

export function plainText(lines: Line[], menu: Word[]): string {
  return lines.map(l => lineText(l, menu)).join('，');
}
export function plainPinyin(lines: Line[], menu: Word[]): string {
  return lines.map(l => linePinyin(l, menu)).join(', ');
}
export function orderTotal(lines: Line[], menu: Word[]): number {
  return lines.reduce((s, l) => s + menu.find(m => m.id === l.wordId)!.stall!.price * l.qty, 0);
}

/** Shrink lines to at most `max` items: lower quantities first, then drop trailing lines (keeps one line of 1+). */
function fitLines(lines: Line[], max: number | undefined): Line[] {
  const out = lines.map(l => ({ ...l }));
  if (max === undefined) return out;
  const cap = Math.max(1, Math.floor(max));
  const sum = () => out.reduce((n, l) => n + l.qty, 0);
  while (sum() > cap) {
    let big = -1;
    for (let i = 0; i < out.length; i++) if (out[i].qty > 1 && (big < 0 || out[i].qty > out[big].qty)) big = i;
    if (big >= 0) out[big].qty--;
    else if (out.length > 1) out.pop();
    else break;
  }
  return out;
}

function randomLines(day: number, items: Word[], maxLines: number, rng: Rng, maxItems?: number): Line[] {
  const cap = day <= 2 ? 1 : day <= 6 ? 2 : 3;
  const maxQty = day <= 4 ? 3 : 5;
  const n = randInt(1, Math.max(1, Math.min(cap, maxLines, items.length)), rng);
  return fitLines(shuffle(items, rng).slice(0, n).map(w => ({ wordId: w.id, qty: randInt(1, maxQty, rng) })), maxItems);
}

/** Ids of vocabulary words for the given characters / phrases; unknown ones are skipped. */
function idsFor(items: string[]): string[] {
  const out: string[] = [];
  for (const h of items) { const w = BY_HANZI.get(h); if (w && !out.includes(w.id)) out.push(w.id); }
  return out;
}
const unique = (ids: string[]): string[] => ids.filter((id, i) => ids.indexOf(id) === i);

/** Vocabulary ids for the characters of `n` as said before a measure word (2 → 两), plus extra characters such as 块 or 点. */
export function numberWordIds(n: number, ...extra: string[]): string[] {
  return idsFor([...numberChars(n, true), ...extra]);
}

function numberChars(n: number, spoken2 = false): string[] {
  return Array.from(spoken2 && n === 2 ? '两' : numToHanzi(n));
}

function linesWordIds(lines: Line[], menu: Word[]): string[] {
  const ids: string[] = [];
  const chars: string[] = [];
  for (const l of lines) {
    const w = menu.find(m => m.id === l.wordId)!;
    ids.push(w.id);
    chars.push(w.stall!.measure, ...numberChars(l.qty, true));
  }
  return [...ids, ...idsFor(chars)];
}

/** `saidLines`: the lines as the customer says them, when they differ from what goes on the tray (family orders). */
function build(kind: CustomerKind, lines: Line[], menu: Word[], text: string, pinyin: string,
  extraIds: string[], extra: Partial<Order> = {}, saidLines: Line[] = lines): Order {
  return {
    kind, lines, text, pinyin, total: orderTotal(lines, menu),
    wordIds: unique([...linesWordIds(saidLines, menu), ...extraIds]),
    ...extra,
  };
}

function plain(day: number, menu: Word[], rng: Rng, kind: 'plain' | 'paying' = 'plain', maxItems?: number): Order {
  const lines = randomLines(day, menu, 3, rng, maxItems);
  return build(kind, lines, menu, plainText(lines, menu), plainPinyin(lines, menu), []);
}

function greeting(rng: Rng): Order {
  const pairs: { text: string; pinyin: string; answer: string; ids: string[] }[] = [
    { text: '你好！', pinyin: 'nǐ hǎo!', answer: '你好', ids: idsFor(['你好']) },
    { text: '谢谢！', pinyin: 'xiè xie!', answer: '不客气', ids: idsFor(['谢谢', '不客气']) },
    { text: '再见！', pinyin: 'zài jiàn!', answer: '再见', ids: idsFor(['再见']) },
  ];
  const p = pick(pairs, rng);
  return {
    kind: 'greeting', lines: [], text: p.text, pinyin: p.pinyin, wordIds: unique(p.ids), total: 0,
    reply: { options: shuffle(['你好', '不客气', '再见'], rng), answer: p.answer },
  };
}

/** `maxItems`: the tray size; the order's total quantity never exceeds it. */
export function makeOrder(day: number, menu: Word[], rng: Rng, kind?: CustomerKind, maxItems?: number): Order {
  let k: CustomerKind = kind ?? pick(kindsForDay(day), rng);
  if (menu.length === 0) return greeting(rng);
  if (k === 'negated' && menu.length < 2) k = 'plain';
  if (k === 'family' && maxItems !== undefined && maxItems < 2) k = 'plain';
  switch (k) {
    case 'greeting': return greeting(rng);
    case 'paying': {
      const o = plain(day, menu, rng, 'paying', maxItems);
      const paid = NOTES.find(n => n > o.total);
      if (paid === undefined) return { ...o, kind: 'plain' };
      return { ...o, paid, wordIds: unique([...o.wordIds, ...idsFor(['块'])]) };
    }
    case 'negated': {
      const wanted = randomLines(day, shuffle(menu, rng).slice(0, Math.max(1, menu.length - 1)), 3, rng, maxItems);
      const rest = menu.filter(m => !wanted.some(l => l.wordId === m.id));
      const no = pick(rest, rng);
      return build('negated', wanted, menu,
        `我要${plainText(wanted, menu)}，不要${no.hanzi}`,
        `wǒ yào ${plainPinyin(wanted, menu)}, bù yào ${no.pinyin}`,
        [no.id, ...idsFor(['我', '要', '不'])]);
    }
    case 'family': {
      const people = shuffle(FAMILY, rng).slice(0, 2);
      const per = people.map(() => randomLines(1, menu, 1, rng)[0]);
      const maxQty = day <= 4 ? 3 : 5;
      const each = maxItems === undefined ? maxQty : Math.min(maxQty, Math.max(1, Math.floor(maxItems / 2)));
      per.forEach(l => { l.qty = Math.min(l.qty, each); });
      const merged: Line[] = [];
      for (const l of per) {
        const m = merged.find(x => x.wordId === l.wordId);
        if (m) m.qty += l.qty; else merged.push({ ...l });
      }
      const text = people.map((p, i) => `${p}要${lineText(per[i], menu)}`).join('，');
      const pinyin = people.map((p, i) => `${pinyinOf(p)} yào ${linePinyin(per[i], menu)}`).join(', ');
      // record what was said (妈妈要一个包子，姐姐要三个包子), not the merged tray total (四)
      return build('family', merged, menu, text, pinyin, idsFor([...people, '要']), {}, per);
    }
    case 'timed': {
      const hour = randInt(1, 12, rng);
      const lines = randomLines(day, menu, 3, rng, maxItems);
      const head = `${hour === 2 ? '两' : numToHanzi(hour)}点来，`;
      const headPinyin = `${numberPinyin(hour, true)} diǎn lái, `;
      return build('timed', lines, menu, head + plainText(lines, menu), headPinyin + plainPinyin(lines, menu),
        idsFor([...numberChars(hour, true), '点', '来']), { readyAt: hour });
    }
    default: return plain(day, menu, rng, 'plain', maxItems);
  }
}

export function trayMatches(order: Order, tray: Line[]): boolean {
  const sum = (lines: Line[]): Map<string, number> => {
    const m = new Map<string, number>();
    for (const l of lines) if (l.qty > 0) m.set(l.wordId, (m.get(l.wordId) ?? 0) + l.qty);
    return m;
  };
  const want = sum(order.lines), have = sum(tray);
  if (want.size !== have.size) return false;
  for (const [id, q] of want) if (have.get(id) !== q) return false;
  return true;
}

export function changeDue(order: Order): number {
  return (order.paid ?? order.total) - order.total;
}

export function changeChoices(order: Order, rng: Rng): number[] {
  const due = changeDue(order);
  const pool: number[] = [];
  for (let c = Math.max(1, due - 10); c <= due + 10; c++) if (c !== due) pool.push(c);   // never 零块
  return shuffle([due, ...shuffle(pool, rng).slice(0, 3)], rng);
}
