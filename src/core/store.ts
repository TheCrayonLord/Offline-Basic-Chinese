import { newSave } from './progress';
import type { Save } from './types';

const KEY = 'zh-games-v1';

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

function validWordState(v: unknown): boolean {
  return isObj(v) && typeof v.level === 'number' && Number.isInteger(v.level) && v.level >= 0 && v.level <= 5
    && typeof v.seen === 'number' && typeof v.lastSeen === 'number'
    && typeof v.due === 'number' && typeof v.taught === 'boolean';
}

/** Merge parsed over defaults; a value of the wrong type is replaced by the default. */
function merge(def: unknown, got: unknown): unknown {
  if (isObj(def)) {
    if (!isObj(got)) return def;
    const out: Json = {};
    for (const k of Object.keys(def)) out[k] = k in got ? merge(def[k], got[k]) : def[k];
    return out;
  }
  if (Array.isArray(def)) {
    return Array.isArray(got) && got.every(x => typeof x === 'string' || typeof x === 'number') ? got : def;
  }
  return typeof got === typeof def && (typeof got !== 'number' || Number.isFinite(got)) ? got : def;
}

export function load(): Save {
  const fresh = newSave();
  let parsed: unknown;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return fresh;
    parsed = JSON.parse(raw);
  } catch {
    return fresh;
  }
  if (!isObj(parsed)) return fresh;
  const { words, ...rest } = parsed;
  const save = merge({ ...fresh, words: {} }, rest) as Save;
  save.version = 1;
  const queued = isObj(rest.stall) ? rest.stall.toIntroduce : undefined;
  if (Array.isArray(queued) && queued.every(x => typeof x === 'string')) save.stall.toIntroduce = queued as string[];
  const hintSeen = isObj(rest.settings) ? rest.settings.soundHintSeen : undefined;
  if (typeof hintSeen === 'boolean') save.settings.soundHintSeen = hintSeen;
  // repair values of the right type but outside what the app can show
  const sets = save.openSets.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 12);
  save.openSets = [...new Set([1, 2, 3, ...sets])];
  const stage = save.journey.stage;
  save.journey.stage = Number.isInteger(stage) ? Math.min(12, Math.max(1, stage)) : 1;
  // numbers: read from the raw value, so one bad score does not throw the other five away
  const numbers = isObj(rest.numbers) ? rest.numbers : {};
  const open = numbers.level;
  save.numbers = {
    level: typeof open === 'number' && Number.isInteger(open) ? Math.min(6, Math.max(1, open)) : 1,
    best: fresh.numbers.best.map((_, i) => {
      const b = Array.isArray(numbers.best) ? numbers.best[i] : undefined;
      return typeof b === 'number' && Number.isInteger(b) ? Math.min(10, Math.max(0, b)) : 0;
    }),
  };
  if (!['always', 'mistake', 'never'].includes(save.settings.pinyin)) save.settings.pinyin = 'mistake';
  save.words = isObj(words)
    ? (Object.fromEntries(Object.entries(words).filter(([, v]) => validWordState(v))) as Save['words'])
    : {};
  return save;
}

export function persist(save: Save): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // storage full or blocked: keep playing, progress just won't persist
  }
}
