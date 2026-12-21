import { newSave } from './progress';
import type { Save } from './types';

const KEY = 'zh-games-v1';

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

function validWordState(v: unknown): boolean {
  return isObj(v) && typeof v.level === 'number' && v.level >= 0 && v.level <= 5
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
