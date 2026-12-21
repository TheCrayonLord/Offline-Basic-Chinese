import { describe, expect, test } from 'vitest';
import { isSingleSyllable, TONE_AMBIGUOUS, toneOf, toneSafe, toneVariants } from '../../src/core/hanzi';
import { mulberry32, type Pick, type PickMode } from '../../src/core/picker';
import type { Word } from '../../src/core/types';
import { WORDS } from '../../src/core/words';
import { startRun, tap, tick, type FallDeps, type FallEvent, type FallState } from '../../src/games/falling/logic';

const single = WORDS.filter(toneSafe);
const multi = WORDS.filter(w => !isSingleSyllable(w));
const pick = (word: Word, mode: PickMode = 'normal'): Pick => ({ word, mode });

/** Deps whose picks cycle through `words`; distractors are the next words in WORDS with a different english. */
function makeDeps(words: Word[], opts: { listening?: boolean; noDistract?: boolean; seed?: number; mode?: PickMode } = {}): FallDeps {
  let i = 0;
  return {
    next: () => pick(words[i++ % words.length], opts.mode ?? 'normal'),
    distract: (w, n) => opts.noDistract ? [] :
      WORDS.filter(x => x.id !== w.id && x.english !== w.english && x.hanzi !== w.hanzi).slice(0, n),
    rng: mulberry32(opts.seed ?? 1),
    listening: opts.listening ?? true,
  };
}

/** Run the state until a prompt with drops exists. */
function spawned(s: FallState, deps: FallDeps): FallState {
  return tick(s, 16, deps).state;
}
const correctDrop = (s: FallState) => s.drops.find(d => d.correct)!;
const wrongDrop = (s: FallState) => s.drops.find(d => !d.correct)!;

/** Answer the current prompt correctly, return the state after the next prompt has spawned. */
function answerRight(s: FallState, deps: FallDeps): { state: FallState; events: FallEvent[] } {
  const r = tap(s, correctDrop(s).id, deps);
  return { state: spawned(r.state, deps), events: r.events };
}

describe('falling logic', () => {
  test('a prompt has exactly one correct drop in distinct lanes', () => {
    const deps = makeDeps(multi);
    const s = spawned(startRun(deps), deps);
    expect(s.prompt?.kind).toBe('meaning');
    expect(s.drops).toHaveLength(3);
    expect(s.drops.filter(d => d.correct)).toHaveLength(1);
    expect(new Set(s.drops.map(d => d.lane)).size).toBe(3);
    expect(correctDrop(s).label).toBe((s.prompt as { word: Word }).word.hanzi);
    expect(s.lives).toBe(3);
  });

  test('tapping the correct drop scores 10, then 20 with a combo', () => {
    const deps = makeDeps(multi);
    let s = spawned(startRun(deps), deps);
    const scores: number[] = [];
    for (let k = 0; k < 2; k++) {
      const word = (s.prompt as { word: Word }).word;
      const r = tap(s, correctDrop(s).id, deps);
      expect(r.events).toEqual([{ type: 'right', wordId: word.id }]);
      scores.push(r.state.score);
      s = spawned(r.state, deps);
    }
    expect(scores).toEqual([10, 30]);
    expect(s.combo).toBe(2);
    expect(s.answered).toBe(2);
  });

  test('wrong tap costs a life, resets combo, reveals the answer for 1200ms and reports wrong for the prompt word', () => {
    const deps = makeDeps(multi);
    let s = spawned(startRun(deps), deps);
    s = answerRight(s, deps).state; // combo 1
    expect(s.combo).toBe(1);
    const word = (s.prompt as { word: Word }).word;
    const r = tap(s, wrongDrop(s).id, deps);
    expect(r.events).toEqual([{ type: 'wrong', wordId: word.id }]);
    expect(r.state.lives).toBe(2);
    expect(r.state.combo).toBe(0);
    expect(r.state.reveal).toEqual({ word, msLeft: 1200 });
    expect(r.state.missed).toEqual([word.id]);
    // after the reveal the board clears and the next prompt spawns on the following tick
    let t = r.state;
    for (let ms = 0; ms < 1200; ms += 100) t = tick(t, 100, deps).state;
    expect(t.reveal).toBeNull();
    expect(t.drops).toEqual([]);
    t = tick(t, 16, deps).state;
    expect(t.drops).toHaveLength(3);
  });

  test('correct drop reaching y=1 costs a life and reports landed', () => {
    const deps = makeDeps(multi);
    let s = spawned(startRun(deps), deps);
    const word = (s.prompt as { word: Word }).word;
    const events: FallEvent[] = [];
    for (let n = 0; n < 200 && !s.reveal; n++) {
      const r = tick(s, 100, deps);
      s = r.state; events.push(...r.events);
    }
    expect(events).toEqual([{ type: 'landed', wordId: word.id }]);
    expect(s.lives).toBe(2);
    expect(s.combo).toBe(0);
    expect(s.reveal?.word).toEqual(word);
    expect(s.missed).toEqual([word.id]);
  });

  test('taps during reveal are ignored', () => {
    const deps = makeDeps(multi);
    let s = spawned(startRun(deps), deps);
    s = tap(s, wrongDrop(s).id, deps).state;
    const before = s;
    for (const d of s.drops) {
      const r = tap(s, d.id, deps);
      expect(r.events).toEqual([]);
      expect(r.state).toEqual(before);
    }
  });

  test('two taps on the same drop record one result', () => {
    const deps = makeDeps(multi);
    const s = spawned(startRun(deps), deps);
    const id = correctDrop(s).id;
    const first = tap(s, id, deps);
    const second = tap(first.state, id, deps);
    expect(first.events).toHaveLength(1);
    expect(second.events).toEqual([]);
    expect(second.state.score).toBe(10);
    // same for a wrong drop
    const w = wrongDrop(s).id;
    const a = tap(s, w, deps);
    const b = tap(a.state, w, deps);
    expect(a.events).toHaveLength(1);
    expect(b.events).toEqual([]);
    expect(b.state.lives).toBe(2);
  });

  test('a 5-minute dt moves drops no further than a 100ms dt', () => {
    const deps = makeDeps(multi);
    const s = spawned(startRun(deps), deps);
    const huge = tick(s, 300_000, deps);
    const normal = tick(s, 100, deps);
    expect(huge).toEqual(normal);
    expect(huge.state.lives).toBe(3);
    expect(huge.state.drops[0].y).toBeGreaterThan(s.drops[0].y);
  });

  test('tick does not mutate its input', () => {
    const deps = makeDeps(multi);
    const s = spawned(startRun(deps), deps);
    const snapshot = JSON.parse(JSON.stringify(s));
    tick(s, 100, deps);
    tap(s, correctDrop(s).id, deps);
    expect(JSON.parse(JSON.stringify(s))).toEqual(snapshot);
  });

  test('third prompt is a tone prompt with the four variants when listening and the word is one syllable', () => {
    const deps = makeDeps(single);
    let s = spawned(startRun(deps), deps);
    const kinds: string[] = [];
    for (let k = 0; k < 3; k++) {
      kinds.push(s.prompt!.kind);
      if (k < 2) s = answerRight(s, deps).state;
    }
    expect(kinds).toEqual(['meaning', 'meaning', 'tone']);
    const word = (s.prompt as { word: Word }).word;
    const variants = toneVariants(word.pinyin);
    expect(s.drops.map(d => d.label).sort()).toEqual([...variants].sort());
    expect(correctDrop(s).label).toBe(variants[toneOf(word.pinyin) - 1]);
    expect(s.drops.every(d => [0, 1, 2].includes(d.lane))).toBe(true);
    // same-lane drops never overlap
    for (const a of s.drops) for (const b of s.drops) {
      if (a !== b && a.lane === b.lane) expect(Math.abs(a.y - b.y)).toBeGreaterThanOrEqual(0.18);
    }
  });

  test('a tone-ambiguous character (教, 长, 好, 一, 不 …) is never a tone prompt', () => {
    const risky = WORDS.filter(w => isSingleSyllable(w) && TONE_AMBIGUOUS.has(w.hanzi));
    expect(risky.length).toBeGreaterThan(5);
    for (const word of risky) {
      const deps = makeDeps([single[0], single[1], word]);
      let s = spawned(startRun(deps), deps);
      s = answerRight(s, deps).state;
      s = answerRight(s, deps).state;
      expect(s.prompt).toMatchObject({ kind: 'meaning', word: { id: word.id } });
    }
  });

  test('tone prompts: the correct drop is not always first, and a multi-syllable third word stays a meaning prompt', () => {
    const firsts = new Set<boolean>();
    for (let seed = 1; seed <= 20; seed++) {
      const deps = makeDeps(single, { seed });
      let s = spawned(startRun(deps), deps);
      s = answerRight(s, deps).state;
      s = answerRight(s, deps).state;
      expect(s.prompt!.kind).toBe('tone');
      const first = s.drops.reduce((a, b) => (a.y > b.y ? a : b)); // highest y lands first
      firsts.add(first.correct);
    }
    expect(firsts.has(false)).toBe(true);

    // multi-syllable word at position 3, with listening on, is an ordinary meaning prompt and the counter moves on
    const deps = makeDeps([...multi.slice(0, 3), ...single.slice(0, 3)]);
    let s = spawned(startRun(deps), deps);
    const kinds: string[] = [];
    for (let k = 0; k < 4; k++) { kinds.push(s.prompt!.kind); s = answerRight(s, deps).state; }
    expect(kinds).toEqual(['meaning', 'meaning', 'meaning', 'meaning']);
  });

  test('listening alternates via audio and english; silent never tone or audio', () => {
    const deps = makeDeps(multi);
    let s = spawned(startRun(deps), deps);
    const vias = new Set<string>();
    for (let k = 0; k < 30; k++) {
      const p = s.prompt as { kind: string; via: string };
      vias.add(p.via);
      s = answerRight(s, deps).state;
    }
    expect(vias).toEqual(new Set(['audio', 'english']));
  });

  test('silent: no tone prompts and all prompts via english', () => {
    const deps = makeDeps(single, { listening: false });
    let s = spawned(startRun(deps), deps);
    for (let k = 0; k < 12; k++) {
      expect(s.prompt).toMatchObject({ kind: 'meaning', via: 'english' });
      s = answerRight(s, deps).state;
    }
    expect(s.answered).toBe(12);
  });

  test('teach pick falls alone at half speed with its meaning and costs nothing when it lands', () => {
    const word = WORDS[0];
    const teachDeps = makeDeps([word], { mode: 'teach' });
    const normalDeps = makeDeps([word], { mode: 'normal' });
    const t0 = spawned(startRun(teachDeps), teachDeps);
    const n0 = spawned(startRun(normalDeps), normalDeps);
    expect(t0.prompt).toEqual({ kind: 'teach', word });
    expect(t0.drops).toHaveLength(1);
    expect(t0.drops[0]).toMatchObject({ label: word.hanzi, sub: word.english, correct: true });
    const t1 = tick(t0, 100, teachDeps).state, n1 = tick(n0, 100, normalDeps).state;
    const dTeach = t1.drops[0].y - t0.drops[0].y, dNormal = n1.drops[0].y - n0.drops[0].y;
    expect(dTeach).toBeCloseTo(dNormal / 2, 6);

    // let it land: taught, no life lost, no reveal, score unchanged
    let s = t0; const events: FallEvent[] = [];
    for (let n = 0; n < 400 && !events.length; n++) { const r = tick(s, 100, teachDeps); s = r.state; events.push(...r.events); }
    expect(events).toEqual([{ type: 'taught', wordId: word.id }]);
    expect(s.lives).toBe(3);
    expect(s.reveal).toBeNull();
    expect(s.score).toBe(0);
    expect(s.missed).toEqual([]);

    // tapping it also teaches, and does not count as an answered prompt
    const r = tap(t0, t0.drops[0].id, teachDeps);
    expect(r.events).toEqual([{ type: 'taught', wordId: word.id }]);
    expect(r.state.lives).toBe(3);
    expect(r.state.score).toBe(0);
    expect(r.state.answered).toBe(0);
  });

  test('speed never exceeds the floor', () => {
    const deps = makeDeps(multi);
    let s = spawned(startRun(deps), deps);
    expect(s.speed).toBe(6000);
    s = answerRight(s, deps).state;
    expect(s.speed).toBeCloseTo(6000 * 0.97, 6);
    for (let k = 0; k < 200; k++) s = answerRight(s, deps).state;
    expect(s.speed).toBe(2200);
    // drops actually cross the board in 2200ms
    const before = correctDrop(s).y;
    const after = correctDrop(tick(s, 100, deps).state).y;
    expect(after - before).toBeCloseTo(100 / 2200, 6);
  });

  test('game over at zero lives emits over once and lists missed word ids without duplicates', () => {
    const deps = makeDeps([multi[0]]); // same word every time
    let s = spawned(startRun(deps), deps);
    const events: FallEvent[] = [];
    for (let n = 0; n < 3000 && !s.over; n++) {
      if (s.reveal || !s.drops.length) { const r = tick(s, 100, deps); s = r.state; events.push(...r.events); continue; }
      const r = tap(s, wrongDrop(s).id, deps); s = r.state; events.push(...r.events);
    }
    expect(s.over).toBe(true);
    expect(s.lives).toBe(0);
    expect(s.missed).toEqual([multi[0].id]);
    // further ticks and taps emit nothing and change nothing
    for (let n = 0; n < 30; n++) {
      const t = tick(s, 100, deps); events.push(...t.events);
      const u = tap(t.state, 1, deps); events.push(...u.events);
      expect(u.state).toEqual(s);
    }
    expect(events.filter(e => e.type === 'over')).toHaveLength(1);
    expect(events.filter(e => e.type === 'wrong')).toHaveLength(3);
  });

  test('fewer distractors available still produces a valid prompt', () => {
    const deps = makeDeps(multi, { noDistract: true });
    const s = spawned(startRun(deps), deps);
    expect(s.drops).toHaveLength(1);
    expect(s.drops[0].correct).toBe(true);
    const r = tap(s, s.drops[0].id, deps);
    expect(r.events[0].type).toBe('right');
  });

  test('next() returning null re-uses words already seen in this run, and idles when none', () => {
    const w = multi[0];
    let calls = 0;
    const deps: FallDeps = { ...makeDeps([w]), next: () => (calls++ === 0 ? pick(w) : null) };
    let s = spawned(startRun(deps), deps);
    s = answerRight(s, deps).state;
    expect((s.prompt as { word: Word }).word).toEqual(w);
    const empty: FallDeps = { ...makeDeps([w]), next: () => null };
    const idle = tick(startRun(empty), 16, empty);
    expect(idle.state.prompt).toBeNull();
    expect(idle.state.drops).toEqual([]);
  });
  test('tapping a drop still above the screen (y < 0) is ignored', () => {
    const deps = makeDeps(single, { listening: true });
    let s = spawned(startRun(deps), deps);
    while (s.prompt?.kind !== 'tone') s = answerRight(s, deps).state;
    const hidden = s.drops.find(d => d.y < 0)!;
    expect(hidden).toBeDefined();
    const r = tap(s, hidden.id, deps);
    expect(r.events).toEqual([]);
    expect(r.state).toBe(s);
  });

  test('a non-finite dt is treated as 0', () => {
    const deps = makeDeps(multi);
    const s = spawned(startRun(deps), deps);
    for (const dt of [NaN, Infinity, -Infinity]) {
      const r = tick(s, dt, deps);
      expect(r.events).toEqual([]);
      expect(r.state.drops.map(d => d.y)).toEqual(s.drops.map(d => d.y));
    }
  });
});
