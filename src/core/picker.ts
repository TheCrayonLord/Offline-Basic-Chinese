import type { Save, Word } from './types';
import { isOpen } from './progress';
import { shuffle, type Rng } from './rng';
import { WORDS } from './words';

export type { Rng } from './rng';
export { mulberry32 } from './rng';

/** Games create `{ newCount: 0 }` per play session. */
export interface Session { newCount: number }
export type PickMode = 'teach' | 'check' | 'normal';
export interface Pick { word: Word; mode: PickMode }
export const MAX_NEW_PER_SESSION = 6;

/** Stable sort after a shuffle, so ties are broken randomly but the key order always holds. */
function sortedBy(words: Word[], rng: Rng, key: (w: Word) => number): Word[] {
  return shuffle(words, rng)
    .map((w, i) => ({ w, i, k: key(w) }))
    .sort((a, b) => a.k - b.k || a.i - b.i)
    .map(x => x.w);
}

/**
 * A 'check' pick (a never-met word from sets 1–3) answered right the first time was already known:
 * give its slot in the new-word budget back, so the limit only counts words that need learning.
 */
export function refundNew(session: Session): void {
  session.newCount = Math.max(0, session.newCount - 1);
}

/**
 * Tracks which picks were 'check' picks so a first right answer can refund the new-word budget.
 * Call `picked` with each batch of picks and `answered` once per answer.
 */
export function checkRefunder(session: Session) {
  const pending = new Set<string>();
  return {
    picked(picks: Pick[]): Pick[] {
      for (const p of picks) if (p.mode === 'check') pending.add(p.word.id);
      return picks;
    },
    answered(wordId: string, correct: boolean): void {
      if (!pending.delete(wordId)) return;
      if (correct) refundNew(session);
    },
  };
}

export function pickWords(save: Save, session: Session, n: number, now: number, rng: Rng,
  filter: (w: Word) => boolean = () => true): Pick[] {
  const pool = WORDS.filter(w => isOpen(save, w) && filter(w));
  const met = pool.filter(w => save.words[w.id]);
  const unmet = pool.filter(w => !save.words[w.id]);
  const level = (w: Word) => save.words[w.id].level;

  const chosen: Word[] = [];
  const take = (w: Word) => { if (chosen.length < n && !chosen.includes(w)) chosen.push(w); };

  sortedBy(met.filter(w => save.words[w.id].due <= now), rng, level).forEach(take);
  for (const w of sortedBy(unmet, rng, x => x.set)) {
    if (chosen.length >= n || session.newCount >= MAX_NEW_PER_SESSION) break;
    chosen.push(w);
    session.newCount++;
  }
  sortedBy(met, rng, level).forEach(take);

  const picks = chosen.map((word): Pick => {
    const state = save.words[word.id];
    const mode: PickMode = !state ? (word.set <= 3 ? 'check' : 'teach') : state.taught ? 'normal' : 'teach';
    return { word, mode };
  });
  return shuffle(picks, rng);
}

export function distractors(answer: Word, n: number, save: Save, rng: Rng,
  filter: (w: Word) => boolean = () => true): Word[] {
  const ok = (w: Word) => w.id !== answer.id && w.english !== answer.english;
  const open = WORDS.filter(w => ok(w) && isOpen(save, w) && filter(w));
  const tiers = [
    open.filter(w => w.tags.some(t => answer.tags.includes(t))),
    open,
    WORDS.filter(ok),
  ];
  const out: Word[] = [];
  for (const tier of tiers) {
    for (const w of shuffle(tier, rng)) {
      if (out.length >= n) return out;
      if (!out.some(o => o.id === w.id || o.english === w.english)) out.push(w);
    }
  }
  return out;
}
