import { isOpen } from '../../core/progress';
import type { Save } from '../../core/types';
import { WORD_BY_ID } from '../../core/words';
import type { DayState } from './day';
import { changeDue, numberWordIds } from './orders';

/**
 * The stall only records words the player can be expected to know: open, and either met before or from
 * sets 1–3 (the ones a Duolingo learner already has). Anything else would later be "tested" cold.
 */
export function recordable(save: Save, ids: string[]): string[] {
  return ids.filter(id => {
    const w = WORD_BY_ID[id];
    return !!w && isOpen(save, w) && (!!save.words[id] || w.set <= 3);
  });
}

/** The words a mistake was about, from the state the mistake was made in. */
export function missedIds(s: DayState): string[] {
  const o = s.order;
  if (!o) return [];
  if (s.phase === 'change') return numberWordIds(changeDue(o), '块');
  if (s.phase === 'wait') return o.readyAt === undefined ? [] : numberWordIds(o.readyAt, '点');
  if (s.phase === 'reply') return o.wordIds;
  return [...new Set(o.lines.map(l => l.wordId))];
}
