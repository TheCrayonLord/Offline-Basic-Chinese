import { describe, expect, test } from 'vitest';
import { checkRefunder, distractors, mulberry32, pickWords, type Session } from '../../src/core/picker';
import { markTaught, newSave, record } from '../../src/core/progress';
import type { Save } from '../../src/core/types';
import { startRun, tap, tick, type FallDeps } from '../../src/games/falling/logic';

const T = 1_800_000_000_000;

/** Plays one Falling run the way the view wires it, always tapping the right tile. */
function playRun(save: Save, answers: number, listening: boolean, seed: number) {
  const rng = mulberry32(seed);
  const session: Session = { newCount: 0 };
  const refund = checkRefunder(session);
  let now = T;
  const deps: FallDeps = {
    next: () => refund.picked(pickWords(save, session, 1, now, rng))[0] ?? null,
    distract: (w, n) => distractors(w, n, save, rng),
    rng, listening,
  };
  let state = startRun(deps);
  const met = new Set<string>();
  let done = 0;
  for (let guard = 0; done < answers && guard < 100_000; guard++) {
    now += 50;
    const r = state.prompt ? tap(state, state.drops.find(d => d.correct && d.y >= 0)?.id ?? -1, deps) : tick(state, 50, deps);
    if (state.prompt && !r.events.length) { state = tick(state, 50, deps).state; continue; }
    state = r.state;
    for (const e of r.events) {
      if (e.type === 'right') { refund.answered(e.wordId, true); save = record(save, e.wordId, true, now); met.add(e.wordId); done++; }
      if (e.type === 'taught') save = markTaught(save, e.wordId, now);
    }
  }
  return { save, met };
}

describe('a fresh Falling run with every answer right', () => {
  for (const listening of [false, true]) {
    test(`meets far more than six words and no word passes level 3 (listening ${listening})`, () => {
      for (const seed of [1, 2, 3]) {
        const { save, met } = playRun(newSave(), 60, listening, seed);
        expect(met.size).toBeGreaterThan(30);
        for (const id of met) expect(save.words[id].level).toBeLessThanOrEqual(3);
      }
    });
  }
});
