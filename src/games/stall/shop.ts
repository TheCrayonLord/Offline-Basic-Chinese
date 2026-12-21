import type { Save } from '../../core/types';
import { isOpen, openWord } from '../../core/progress';
import { WORDS } from '../../core/words';
import type { DayConfig } from './day';

export interface ShopItem { id: string; kind: 'word' | 'patience' | 'tray'; wordId?: string; cost: number; label: string }

const PATIENCE_COSTS = [40, 80, 120];
const TRAY_COSTS = [60, 120];
const MAX_WORD_ITEMS = 4;
const WORD_PREFIX = 'word:';

export function shopItems(save: Save): ShopItem[] {
  const maxOpen = Math.max(0, ...save.openSets);
  const cost = 10 + 5 * save.stall.menu.length;
  const items: ShopItem[] = WORDS
    .filter(w => w.stall && !save.stall.menu.includes(w.id) && (isOpen(save, w) || w.set <= maxOpen + 1))
    .map((w, i) => ({ w, i }))
    .sort((a, b) => a.w.set - b.w.set || a.i - b.i)
    .slice(0, MAX_WORD_ITEMS)
    .map(({ w }) => ({ id: WORD_PREFIX + w.id, kind: 'word' as const, wordId: w.id, cost, label: `${w.hanzi} ${w.english}` }));
  const { patience, tray } = save.stall.upgrades;
  if (patience < PATIENCE_COSTS.length) {
    items.push({ id: 'patience', kind: 'patience', cost: PATIENCE_COSTS[patience], label: 'Patient customers (+3 s)' });
  }
  if (tray < TRAY_COSTS.length) {
    items.push({ id: 'tray', kind: 'tray', cost: TRAY_COSTS[tray], label: 'Bigger tray (+2 items)' });
  }
  return items;
}

/** Returns the same save object when the item is unknown or cannot be afforded. */
export function buy(save: Save, itemId: string): Save {
  const item = shopItems(save).find(i => i.id === itemId);
  if (!item || save.coins < item.cost) return save;
  const paid: Save = { ...save, coins: save.coins - item.cost };
  if (item.kind === 'word') {
    const bought: Save = {
      ...paid, stall: { ...paid.stall, menu: [...paid.stall.menu, item.wordId!], toIntroduce: [...(paid.stall.toIntroduce ?? []).filter(id => id !== item.wordId!), item.wordId!] },
    };
    return openWord(bought, item.wordId!);
  }
  const upgrades = { ...paid.stall.upgrades, [item.kind]: paid.stall.upgrades[item.kind] + 1 };
  return { ...paid, stall: { ...paid.stall, upgrades } };
}

/** Call when a customer introducing `wordId` arrives: takes that one word off the queue. */
export function consumeIntroduction(save: Save, wordId: string): Save {
  return removeIntroduced(save, [wordId]);
}

/** Removes exactly the given introductions from the queue (the whole day's, for tests and tools). */
export function consumeIntroduced(save: Save, cfg: DayConfig): Save {
  return removeIntroduced(save, cfg.introduce ?? []);
}

function removeIntroduced(save: Save, done: string[]): Save {
  const queue = save.stall.toIntroduce;
  if (!queue || done.length === 0) return save;
  const left = queue.filter(id => !done.includes(id));
  if (left.length === queue.length) return save;
  const { toIntroduce: _old, ...stall } = save.stall;
  return { ...save, stall: left.length > 0 ? { ...stall, toIntroduce: left } : stall };
}
