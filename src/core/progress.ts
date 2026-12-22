import type { Level, Save, Word, WordState } from './types';
import { WORDS } from './words';

const MIN = 60_000, DAY = 86_400_000;
/** Index = level. Time until a word is due again after a correct answer at that level. */
export const INTERVAL_MS: number[] = [0, 10 * MIN, DAY, 3 * DAY, 7 * DAY, 21 * DAY];

export function newSave(): Save {
  return {
    version: 1,
    words: {},
    openSets: [1, 2, 3],
    earlyWords: [],
    streak: { count: 0, lastDay: '' },
    coins: 0,
    stall: {
      day: 1,
      menu: WORDS.filter(w => w.set <= 3 && w.stall).slice(0, 4).map(w => w.id),
      upgrades: { patience: 0, tray: 0 },
      rushBest: 0,
    },
    journey: { stage: 1, stars: [] },
    fallingBest: 0,
    numbers: { level: 1, best: [0, 0, 0, 0, 0, 0] },
    settings: { sound: true, pinyin: 'mistake' },
  };
}

function withWord(save: Save, id: string, state: WordState): Save {
  return { ...save, words: { ...save.words, [id]: state } };
}

export function record(save: Save, wordId: string, correct: boolean, now: number): Save {
  const prev = save.words[wordId];
  // A right answer on a word that is not due yet is practice, not proof of memory: no level gain.
  if (prev && correct && now < prev.due) {
    return withWord(save, wordId, { ...prev, seen: prev.seen + 1, lastSeen: now });
  }
  let level: Level;
  let taught: boolean;
  if (!prev) {
    const early = (WORDS.find(w => w.id === wordId)?.set ?? 99) <= 3;
    if (early) {
      level = correct ? 3 : 0;
      taught = correct;
    } else {
      level = correct ? 1 : 0;
      taught = true;
    }
  } else {
    level = (correct ? Math.min(5, prev.level + 1) : Math.max(0, prev.level - 2)) as Level;
    taught = prev.taught;
  }
  return withWord(save, wordId, {
    level,
    seen: (prev?.seen ?? 0) + 1,
    lastSeen: now,
    due: correct ? now + INTERVAL_MS[level] : now,
    taught,
  });
}

export function markTaught(save: Save, wordId: string, now: number): Save {
  const prev = save.words[wordId];
  return withWord(save, wordId, prev
    ? { ...prev, taught: true, due: now }
    : { level: 0, seen: 0, lastSeen: 0, due: now, taught: true });
}

export function openSet(save: Save, set: number): Save {
  return save.openSets.includes(set) ? save : { ...save, openSets: [...save.openSets, set] };
}

export function openWord(save: Save, wordId: string): Save {
  return save.earlyWords.includes(wordId) ? save : { ...save, earlyWords: [...save.earlyWords, wordId] };
}

export function isOpen(save: Save, word: Word): boolean {
  return save.openSets.includes(word.set) || save.earlyWords.includes(word.id);
}

function dayNumber(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / DAY;
}

export function touchStreak(save: Save, today: string): Save {
  const { count, lastDay } = save.streak;
  if (lastDay === today) return save;
  const consecutive = lastDay !== '' && dayNumber(today) - dayNumber(lastDay) === 1;
  return { ...save, streak: { count: consecutive ? count + 1 : 1, lastDay: today } };
}
