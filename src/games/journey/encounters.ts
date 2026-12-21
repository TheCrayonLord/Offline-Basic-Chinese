import { toneOf, toneSafe, toneVariants } from '../../core/hanzi';
import type { Pick, Rng } from '../../core/picker';
import { openSet } from '../../core/progress';
import { shuffle } from '../../core/rng';
import type { Save, Tag, Word } from '../../core/types';
import { WORDS } from '../../core/words';
import type { StageDef } from './stages';

/** `inGate` marks a gate round: answering it never advances the top-level index. */
export type Encounter =
  | { type: 'gift'; word: Word }
  | { type: 'signpost'; goal: Word; signs: Word[]; inGate?: boolean }
  | { type: 'eavesdrop'; word: Word; options: Word[]; silent: boolean; inGate?: boolean }
  | { type: 'toneBridge'; steps: { word: Word; planks: string[]; answer: number }[] }
  /** `ask`: 'want' when the word is a thing you can hand over (我要…), else 'meaning' (“…”是什么意思？). */
  | { type: 'swap'; want: Word; pack: Word[]; ask: 'want' | 'meaning'; inGate?: boolean }
  | { type: 'gate'; rounds: Encounter[]; msPerRound: number };

export interface JourneyDeps {
  picks(n: number): Pick[];
  distract(w: Word, n: number): Word[];
  rng: Rng;
  listening: boolean;
}

export interface StageRun {
  index: number;
  hearts: number;
  results: { wordId: string; correct: boolean }[];
  done: 'no' | 'passed' | 'failed';
}

const CHOICES = 3;
const GATE_ROUNDS = 6;
const GATE_MS = 8000;
const BASIC = ['signpost', 'eavesdrop', 'swap'] as const;
type Basic = typeof BASIC[number];

/** Answer plus up to 2 distractors, shuffled; never repeats an id or an english meaning. */
function choicesFor(answerWord: Word, deps: JourneyDeps): Word[] {
  const out: Word[] = [answerWord];
  const add = (w: Word) => {
    if (out.length < CHOICES && !out.some(o => o.id === w.id || o.english === w.english)) out.push(w);
  };
  deps.distract(answerWord, CHOICES - 1).forEach(add);
  if (out.length < 2) shuffle(WORDS, deps.rng).forEach(add);
  return shuffle(out, deps.rng);
}

const NOT_THING_TAGS: Tag[] = ['verb', 'adjective', 'measure', 'number', 'place', 'money', 'work'];
/** Things in the grammatical sense that still do not work after a bare 我要. */
const TOO_VAGUE = new Set(['东西']);
const NOT_SHOP_THING_TAGS: Tag[] = [...NOT_THING_TAGS, 'other'];

/**
 * A word for something you could hand to someone (so 我要… makes sense): stall food, or food or drink,
 * or a 'shopping' item that is not also a place, money, a job, a verb, an adjective, a measure,
 * a number or an abstract word (一共, 商店, 服务员 …). Never anything tagged as a non-thing.
 */
export function canHandOver(w: Word): boolean {
  const has = (tags: Tag[]) => w.tags.some(t => tags.includes(t));
  const thing = !!w.stall || has(['food', 'drink']) || (w.tags.includes('shopping') && !has(NOT_SHOP_THING_TAGS));
  return thing && !has(NOT_THING_TAGS) && !TOO_VAGUE.has(w.hanzi);
}

function basic(kind: Basic, word: Word, deps: JourneyDeps, inGate: boolean): Encounter {
  const extra = inGate ? { inGate: true } : {};
  const list = choicesFor(word, deps);
  if (kind === 'signpost') return { type: 'signpost', goal: word, signs: list, ...extra };
  if (kind === 'eavesdrop') return { type: 'eavesdrop', word, options: list, silent: !deps.listening, ...extra };
  return { type: 'swap', want: word, pack: list, ask: canHandOver(word) ? 'want' : 'meaning', ...extra };
}

function toneBridge(singles: Word[], rng: Rng): Encounter {
  const steps = [0, 1, 2].map(i => {
    const word = singles[i % singles.length];
    const variants = toneVariants(word.pinyin);
    const correct = variants[toneOf(word.pinyin) - 1];
    const planks = shuffle(variants, rng);
    return { word, planks, answer: planks.indexOf(correct) };
  });
  return { type: 'toneBridge', steps };
}

export function buildStage(_stage: StageDef, deps: JourneyDeps): Encounter[] {
  const picks = deps.picks(8);
  if (picks.length === 0) return [];
  const rng = deps.rng;

  const gifts: Encounter[] = [];
  for (const p of picks) {
    if (p.mode === 'teach' && !gifts.some(g => g.type === 'gift' && g.word.id === p.word.id)) {
      gifts.push({ type: 'gift', word: p.word });
    }
  }

  const words = shuffle(picks.map(p => p.word), rng);
  let next = 0;
  const target = (): Word => words[next++ % words.length];

  const singles: Word[] = [];
  for (const p of picks) if (toneSafe(p.word) && !singles.some(s => s.id === p.word.id)) singles.push(p.word);
  const bridge = deps.listening && singles.length >= 3;

  const kinds: (Basic | 'toneBridge')[] = [...BASIC, bridge ? 'toneBridge' : 'signpost', BASIC[Math.floor(rng() * BASIC.length)]];
  const encounters = shuffle(kinds, rng).map(kind =>
    kind === 'toneBridge' ? toneBridge(shuffle(singles, rng), rng) : basic(kind, target(), deps, false));

  const rounds = Array.from({ length: GATE_ROUNDS }, () =>
    basic(BASIC[Math.floor(rng() * BASIC.length)], target(), deps, true));

  return [...gifts, ...encounters, { type: 'gate', rounds, msPerRound: GATE_MS }];
}

export function startStage(): StageRun {
  return { index: 0, hearts: 3, results: [], done: 'no' };
}

/** Finished one encounter (or one gate round): bump the index unless in the gate; fail at 0 hearts. */
function settle(run: StageRun, hearts: number, add: { wordId: string; correct: boolean }[], top: boolean): StageRun {
  return {
    index: run.index + (top ? 1 : 0),
    hearts,
    results: [...run.results, ...add],
    done: hearts <= 0 ? 'failed' : run.done,
  };
}

function targetId(enc: Encounter): string | undefined {
  return enc.type === 'signpost' ? enc.goal.id : enc.type === 'eavesdrop' ? enc.word.id
    : enc.type === 'swap' ? enc.want.id : undefined;
}

export function answer(run: StageRun, enc: Encounter, choice: string | number, step = 0):
  { run: StageRun; correct: boolean; advance: boolean } {
  if (run.done !== 'no') return { run, correct: false, advance: false };
  if (enc.type === 'gift') return { run: settle(run, run.hearts, [], true), correct: true, advance: true };
  if (enc.type === 'gate') return { run, correct: false, advance: false };
  if (enc.type === 'toneBridge') {
    const s = enc.steps[step];
    if (!s) return { run, correct: false, advance: false };
    const correct = choice === s.answer;
    const hearts = run.hearts - (correct ? 0 : 1);
    const last = step >= enc.steps.length - 1 || hearts <= 0;
    const nextRun = settle(run, hearts, [{ wordId: s.word.id, correct }], last);
    return { run: nextRun, correct, advance: last };
  }
  const id = targetId(enc)!;
  const correct = choice === id;
  const nextRun = settle(run, run.hearts - (correct ? 0 : 1), [{ wordId: id, correct }], !enc.inGate);
  return { run: nextRun, correct, advance: true };
}

/** A gate round ran out of time (or any encounter): counts as wrong. */
export function timeout(run: StageRun, enc: Encounter): { run: StageRun; advance: boolean } {
  if (run.done !== 'no' || enc.type === 'gate') return { run, advance: false };
  if (enc.type === 'gift') return { run: settle(run, run.hearts, [], true), advance: true };
  const hearts = run.hearts - 1;
  if (enc.type === 'toneBridge') {
    return { run: settle(run, hearts, enc.steps.map(s => ({ wordId: s.word.id, correct: false })), true), advance: true };
  }
  const inGate = 'inGate' in enc && enc.inGate;
  return { run: settle(run, hearts, [{ wordId: targetId(enc)!, correct: false }], !inGate), advance: true };
}

/** Call when the last gate round has been answered: passes the stage if any heart is left. */
export function finishGate(run: StageRun): StageRun {
  if (run.done !== 'no') return run;
  return { ...run, index: run.index + 1, done: run.hearts > 0 ? 'passed' : 'failed' };
}

export function stars(run: StageRun): 0 | 1 | 2 | 3 {
  return run.done === 'passed' ? (Math.max(1, Math.min(3, run.hearts)) as 1 | 2 | 3) : 0;
}

export function applyResult(save: Save, stage: number, run: StageRun): Save {
  if (run.done !== 'passed') return save;
  const old = save.journey.stars.slice();
  while (old.length < stage) old.push(0);
  old[stage - 1] = Math.max(old[stage - 1], stars(run));
  let out: Save = { ...save, journey: { ...save.journey, stars: old } };
  if (stage === save.journey.stage && stage < 12) {
    out = openSet({ ...out, journey: { ...out.journey, stage: stage + 1 } }, stage + 1);
  }
  return out;
}
