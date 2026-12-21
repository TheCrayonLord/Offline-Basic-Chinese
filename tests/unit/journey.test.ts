import { describe, expect, test } from 'vitest';
import { isSingleSyllable, TONE_AMBIGUOUS, toneSafe, toneVariants } from '../../src/core/hanzi';
import { mulberry32, type Pick, type PickMode } from '../../src/core/picker';
import { newSave } from '../../src/core/progress';
import type { Save, Word } from '../../src/core/types';
import { SET_NAMES, WORDS } from '../../src/core/words';
import { STAGES } from '../../src/games/journey/stages';
import {
  answer, applyResult, buildStage, canHandOver, finishGate, startStage, stars, timeout,
  type Encounter, type JourneyDeps, type StageRun,
} from '../../src/games/journey/encounters';

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

function makeDeps(opts: { words?: Word[]; modes?: PickMode[]; listening?: boolean; seed?: number; distractN?: number } = {}): JourneyDeps {
  const words = opts.words ?? WORDS.filter(w => w.set === 3);
  return {
    picks: n => Array.from({ length: Math.min(n, words.length) }, (_, i): Pick =>
      ({ word: words[i], mode: opts.modes?.[i] ?? 'normal' })),
    distract: (w, n) => WORDS.filter(x => x.id !== w.id && x.english !== w.english)
      .slice(0, Math.min(n, opts.distractN ?? n)),
    rng: mulberry32(opts.seed ?? 1),
    listening: opts.listening ?? true,
  };
}
/** Four single-syllable words then four others from one set, so a toneBridge is possible. */
const richSet = (set: number) => {
  const inSet = WORDS.filter(w => w.set === set);
  return [...inSet.filter(toneSafe).slice(0, 4), ...inSet.filter(w => !isSingleSyllable(w)).slice(0, 4)];
};
const stage = (n: number) => STAGES[n - 1];

function choiceLists(e: Encounter): Word[][] {
  switch (e.type) {
    case 'signpost': return [e.signs];
    case 'eavesdrop': return [e.options];
    case 'swap': return [e.pack];
    case 'gate': return e.rounds.flatMap(choiceLists);
    default: return [];
  }
}
const answerOf = (e: Encounter): Word | undefined =>
  e.type === 'signpost' ? e.goal : e.type === 'eavesdrop' ? e.word : e.type === 'swap' ? e.want : undefined;
const correctChoice = (e: Encounter): string => answerOf(e)!.id;
const wrongChoice = (e: Encounter): string => choiceLists(e)[0].find(w => w.id !== answerOf(e)!.id)!.id;
const top = (e: Encounter[]) => e.filter(x => x.type !== 'gift' && x.type !== 'gate');

describe('stages', () => {
  test('twelve stages mapped to sets 1-12', () => {
    expect(STAGES).toHaveLength(12);
    STAGES.forEach((s, i) => {
      expect(s.n).toBe(i + 1);
      expect(s.set).toBe(i + 1);
      expect(s.name).toBe(SET_NAMES[i]);
    });
    expect(STAGES.map(s => s.scene)).toEqual(['village', 'teahouse', 'market', 'courtyard', 'clocktower',
      'crossroads', 'workshop', 'garden', 'bazaar', 'riverside', 'school', 'city']);
  });
});

describe('buildStage', () => {
  test('a stage is gifts, then five encounters, then a gate with six rounds', () => {
    for (const seed of SEEDS) {
      const deps = makeDeps({ words: richSet(5), modes: ['teach', 'normal', 'teach'], seed });
      const enc = buildStage(stage(5), deps);
      const gifts = enc.filter(e => e.type === 'gift');
      expect(gifts).toHaveLength(2);
      expect(enc.slice(0, 2).every(e => e.type === 'gift')).toBe(true);
      expect(enc).toHaveLength(2 + 5 + 1);
      const gate = enc[enc.length - 1];
      expect(gate.type).toBe('gate');
      if (gate.type !== 'gate') throw new Error();
      expect(gate.rounds).toHaveLength(6);
      expect(gate.msPerRound).toBe(8000);
      expect(gate.rounds.every(r => ['signpost', 'eavesdrop', 'swap'].includes(r.type))).toBe(true);
    }
  });

  test('swap asks for the thing only when it can be handed over; otherwise asks its meaning', () => {
    const thing = canHandOver;   // its word list is pinned down in the 'swap asks 我要…' test below
    const asks = new Set<string>();
    for (const seed of SEEDS) {
      for (const set of [2, 3, 7, 9]) {
        const words = WORDS.filter(w => w.set === set).slice(seed % 5, seed % 5 + 8);
        const enc = buildStage(stage(set), makeDeps({ words, seed }));
        const all = enc.flatMap(e => e.type === 'gate' ? [e, ...e.rounds] : [e]);
        for (const e of all) {
          if (e.type !== 'swap') continue;
          asks.add(e.ask);
          expect(e.ask).toBe(thing(e.want) ? 'want' : 'meaning');
        }
      }
    }
    expect([...asks].sort()).toEqual(['meaning', 'want']);
  });

  test('empty picks give an empty stage', () => {
    expect(buildStage(stage(1), makeDeps({ words: [] }))).toEqual([]);
  });

  test('each of signpost, eavesdrop and swap appears; one toneBridge when listening', () => {
    for (const seed of SEEDS) {
      const enc = top(buildStage(stage(1), makeDeps({ words: richSet(1), seed })));
      expect(enc).toHaveLength(5);
      const types = enc.map(e => e.type);
      for (const t of ['signpost', 'eavesdrop', 'swap']) expect(types).toContain(t);
      expect(types.filter(t => t === 'toneBridge')).toHaveLength(1);
    }
  });

  test('toneBridge: three steps, planks are the four tone variants, answer indexes the right one', () => {
    for (const seed of SEEDS) {
      const enc = buildStage(stage(1), makeDeps({ words: richSet(1), seed }));
      const tb = enc.find(e => e.type === 'toneBridge');
      if (!tb || tb.type !== 'toneBridge') throw new Error('no toneBridge');
      expect(tb.steps).toHaveLength(3);
      expect(new Set(tb.steps.map(s => s.word.id)).size).toBe(3);
      for (const s of tb.steps) {
        expect(isSingleSyllable(s.word)).toBe(true);
        expect([...s.planks].sort()).toEqual([...toneVariants(s.word.pinyin)].sort());
        expect(s.planks[s.answer]).toBe(s.word.pinyin);
      }
    }
  });

  test('a toneBridge never uses a tone-ambiguous character', () => {
    const risky = WORDS.filter(w => isSingleSyllable(w) && TONE_AMBIGUOUS.has(w.hanzi));
    const safe = WORDS.filter(toneSafe);
    for (const seed of SEEDS) {
      // mostly risky singles: either no bridge, or a bridge built only from the safe ones
      const words = [...risky.slice(seed % 5, seed % 5 + 5), ...safe.slice(seed % 7, seed % 7 + 3)];
      for (const e of buildStage(stage(3), makeDeps({ words, seed }))) {
        if (e.type === 'toneBridge') for (const st of e.steps) expect(TONE_AMBIGUOUS.has(st.word.hanzi)).toBe(false);
      }
      const onlyRisky = buildStage(stage(3), makeDeps({ words: risky.slice(0, 8), seed }));
      expect(onlyRisky.some(e => e.type === 'toneBridge')).toBe(false);
    }
  });

  test('toneBridge falls back to a signpost with fewer than three single-syllable words', () => {
    const multi = WORDS.filter(w => !isSingleSyllable(w)).slice(0, 8);
    const two = [...WORDS.filter(isSingleSyllable).slice(0, 2), ...multi.slice(0, 6)];
    for (const words of [multi, two]) {
      const enc = buildStage(stage(1), makeDeps({ words }));
      expect(enc.some(e => e.type === 'toneBridge')).toBe(false);
      expect(top(enc)).toHaveLength(5);
    }
  });

  test('silent stage has no toneBridge anywhere and eavesdrop is marked silent', () => {
    for (const seed of SEEDS) {
      const enc = buildStage(stage(1), makeDeps({ words: richSet(1), listening: false, seed }));
      const all = enc.flatMap(e => e.type === 'gate' ? [e, ...e.rounds] : [e]);
      expect(all.some(e => e.type === 'toneBridge')).toBe(false);
      const eaves = all.filter(e => e.type === 'eavesdrop');
      expect(eaves.length).toBeGreaterThan(0);
      for (const e of eaves) if (e.type === 'eavesdrop') expect(e.silent).toBe(true);
    }
  });

  test('listening stage eavesdrops are not silent', () => {
    const enc = buildStage(stage(1), makeDeps({ words: richSet(1) }));
    for (const e of enc) if (e.type === 'eavesdrop') expect(e.silent).toBe(false);
  });

  test('every choice list contains the answer exactly once and no duplicate meanings', () => {
    for (const seed of SEEDS) {
      for (const distractN of [undefined, 1, 0]) {
        const enc = buildStage(stage(3), makeDeps({ words: richSet(3), seed, distractN }));
        for (const e of enc) for (const list of choiceLists(e)) {
          const a = enc.length && (e.type === 'gate' ? undefined : answerOf(e));
          expect(list.length).toBeGreaterThanOrEqual(2);
          expect(list.length).toBeLessThanOrEqual(3);
          expect(new Set(list.map(w => w.english)).size).toBe(list.length);
          expect(new Set(list.map(w => w.id)).size).toBe(list.length);
          if (a) expect(list.filter(w => w.id === a.id)).toHaveLength(1);
        }
        const gate = enc[enc.length - 1];
        if (gate.type === 'gate') for (const r of gate.rounds) {
          expect(choiceLists(r)[0].filter(w => w.id === answerOf(r)!.id)).toHaveLength(1);
        }
      }
    }
  });

  test('with a single available distractor the encounter still has at least two choices', () => {
    const enc = buildStage(stage(3), makeDeps({ words: richSet(3), distractN: 1 }));
    for (const e of enc) for (const l of choiceLists(e)) expect(l.length).toBeGreaterThanOrEqual(2);
    const none = buildStage(stage(3), makeDeps({ words: richSet(3), distractN: 0 }));
    for (const e of none) for (const l of choiceLists(e)) expect(l.length).toBeGreaterThanOrEqual(2);
  });

  test('check picks are ordinary targets with no gift', () => {
    const enc = buildStage(stage(1), makeDeps({ words: richSet(1), modes: Array(8).fill('check') }));
    expect(enc.some(e => e.type === 'gift')).toBe(false);
  });

  test('does not mutate the picks it receives', () => {
    const deps = makeDeps({ words: richSet(2) });
    const picks = deps.picks(8);
    const copy = JSON.stringify(picks);
    buildStage(stage(2), { ...deps, picks: () => picks });
    expect(JSON.stringify(picks)).toBe(copy);
  });
});

describe('play', () => {
  const build = (seed = 1, extra: Parameters<typeof makeDeps>[0] = {}) =>
    buildStage(stage(1), makeDeps({ words: richSet(1), seed, ...extra }));

  test('teach picks get a gift before first use; gifts cannot be failed', () => {
    const enc = buildStage(stage(1), makeDeps({ words: richSet(1), modes: ['teach'] }));
    expect(enc[0].type).toBe('gift');
    const run = startStage();
    for (const choice of ['nope', 7, 'x']) {
      const r = answer(run, enc[0], choice);
      expect(r.correct).toBe(true);
      expect(r.advance).toBe(true);
      expect(r.run.hearts).toBe(3);
      expect(r.run.index).toBe(1);
      expect(r.run.results).toEqual([]);
    }
  });

  test('startStage has three hearts', () => {
    expect(startStage()).toEqual({ index: 0, hearts: 3, results: [], done: 'no' });
  });

  test('correct answer records a result and advances without losing a heart', () => {
    const enc = top(build());
    const e = enc.find(x => x.type === 'signpost')!;
    const r = answer(startStage(), e, correctChoice(e));
    expect(r.correct).toBe(true);
    expect(r.advance).toBe(true);
    expect(r.run.hearts).toBe(3);
    expect(r.run.index).toBe(1);
    expect(r.run.results).toEqual([{ wordId: correctChoice(e), correct: true }]);
  });

  test('wrong answer costs a heart and advances; three wrong fails the stage', () => {
    const enc = top(build()).filter(e => e.type !== 'toneBridge');
    let run: StageRun = startStage();
    const input = JSON.stringify(run);
    for (let i = 0; i < 3; i++) {
      const before = run;
      const r = answer(run, enc[i], wrongChoice(enc[i]));
      expect(r.correct).toBe(false);
      expect(r.advance).toBe(true);
      expect(r.run.hearts).toBe(3 - (i + 1));
      expect(r.run.index).toBe(i + 1);
      expect(r.run.results[i]).toEqual({ wordId: answerOf(enc[i])!.id, correct: false });
      expect(r.run.done).toBe(i === 2 ? 'failed' : 'no');
      expect(before.hearts).toBe(3 - i); // input untouched
      run = r.run;
    }
    expect(JSON.stringify(startStage())).toBe(input);
  });

  test('toneBridge needs all three steps; a wrong step costs a heart and moves on', () => {
    const tb = build().find(e => e.type === 'toneBridge');
    if (!tb || tb.type !== 'toneBridge') throw new Error();
    let run = startStage();
    const r0 = answer(run, tb, tb.steps[0].answer, 0);
    expect(r0).toMatchObject({ correct: true, advance: false });
    expect(r0.run.index).toBe(0);
    const r1 = answer(r0.run, tb, (tb.steps[1].answer + 1) % 4, 1);
    expect(r1).toMatchObject({ correct: false, advance: false });
    expect(r1.run.hearts).toBe(2);
    const r2 = answer(r1.run, tb, tb.steps[2].answer, 2);
    expect(r2).toMatchObject({ correct: true, advance: true });
    expect(r2.run.index).toBe(1);
    expect(r2.run.hearts).toBe(2);
    expect(r2.run.results.map(x => x.correct)).toEqual([true, false, true]);
    expect(r2.run.results.map(x => x.wordId)).toEqual(tb.steps.map(s => s.word.id));
    run = r2.run;
  });

  test('toneBridge losing the last heart advances immediately and fails', () => {
    const tb = build().find(e => e.type === 'toneBridge');
    if (!tb || tb.type !== 'toneBridge') throw new Error();
    const run: StageRun = { index: 0, hearts: 1, results: [], done: 'no' };
    const r = answer(run, tb, (tb.steps[0].answer + 1) % 4, 0);
    expect(r.run.done).toBe('failed');
    expect(r.advance).toBe(true);
  });

  test('gate rounds do not advance the top-level index; timeout counts as wrong', () => {
    const gate = build().at(-1)!;
    if (gate.type !== 'gate') throw new Error();
    let run = startStage();
    const ok = answer(run, gate.rounds[0], correctChoice(gate.rounds[0]));
    expect(ok.correct).toBe(true);
    expect(ok.advance).toBe(true);
    expect(ok.run.index).toBe(0);
    const t = timeout(ok.run, gate.rounds[1]);
    expect(t.advance).toBe(true);
    expect(t.run.hearts).toBe(2);
    expect(t.run.index).toBe(0);
    expect(t.run.results.at(-1)).toEqual({ wordId: answerOf(gate.rounds[1])!.id, correct: false });
    run = t.run;
    expect(run.done).toBe('no');
  });

  test('timeout on the last heart fails the stage', () => {
    const gate = build().at(-1)!;
    if (gate.type !== 'gate') throw new Error();
    const t = timeout({ index: 0, hearts: 1, results: [], done: 'no' }, gate.rounds[0]);
    expect(t.run.done).toBe('failed');
    expect(t.run.hearts).toBe(0);
  });

  test('finishing the gate with hearts passes; stars equal hearts left', () => {
    for (const hearts of [1, 2, 3]) {
      const run = finishGate({ index: 7, hearts, results: [], done: 'no' });
      expect(run.done).toBe('passed');
      expect(stars(run)).toBe(hearts);
    }
    expect(stars(startStage())).toBe(0);
    expect(stars({ index: 3, hearts: 0, results: [], done: 'failed' })).toBe(0);
    expect(finishGate({ index: 7, hearts: 0, results: [], done: 'failed' }).done).toBe('failed');
  });

  test('a full perfect play-through passes with three stars', () => {
    for (const seed of SEEDS) {
      const enc = build(seed);
      let run = startStage();
      for (const e of enc) {
        if (e.type === 'gift') run = answer(run, e, 0).run;
        else if (e.type === 'toneBridge') {
          for (let s = 0; s < 3; s++) run = answer(run, e, e.steps[s].answer, s).run;
        } else if (e.type === 'gate') {
          for (const r of e.rounds) run = answer(run, r, correctChoice(r)).run;
          run = finishGate(run);
        } else run = answer(run, e, correctChoice(e)).run;
      }
      expect(run.done).toBe('passed');
      expect(stars(run)).toBe(3);
      expect(run.index).toBe(enc.length);
    }
  });
});

describe('applyResult', () => {
  const passed = (hearts: number): StageRun => ({ index: 7, hearts, results: [], done: 'passed' });
  const at = (stageN: number, stars: number[] = []): Save => ({ ...newSave(), journey: { stage: stageN, stars } });

  test('passing the current stage unlocks the next stage and its set', () => {
    const save = at(1);
    const out = applyResult(save, 1, passed(2));
    expect(out.journey).toEqual({ stage: 2, stars: [2] });
    expect(out.openSets).toContain(2);
    expect(save.journey).toEqual({ stage: 1, stars: [] });
  });

  test('unlocking stage 4 opens set 4', () => {
    const out = applyResult(at(3, [3, 3]), 3, passed(1));
    expect(out.journey.stage).toBe(4);
    expect(out.openSets).toContain(4);
    expect(out.journey.stars).toEqual([3, 3, 1]);
  });

  test('replaying an old stage only improves stars', () => {
    const save = at(5, [1, 3, 2, 1]);
    const better = applyResult(save, 1, passed(3));
    expect(better.journey).toEqual({ stage: 5, stars: [3, 3, 2, 1] });
    const worse = applyResult(save, 2, passed(1));
    expect(worse.journey).toEqual({ stage: 5, stars: [1, 3, 2, 1] });
  });

  test('failing changes nothing in the save', () => {
    const save = at(2, [3]);
    const out = applyResult(save, 2, { index: 3, hearts: 0, results: [], done: 'failed' });
    expect(out).toEqual(save);
  });

  test('stage 12 pass does not unlock a stage 13', () => {
    const out = applyResult(at(12, Array(11).fill(3)), 12, passed(2));
    expect(out.journey.stage).toBe(12);
    expect(out.journey.stars).toHaveLength(12);
    expect(out.journey.stars[11]).toBe(2);
    expect(out.openSets).not.toContain(13);
  });
});

describe('swap asks 我要… only for things you can hand over', () => {
  test('no place, money, job, verb, adjective, measure or number word is a "want"', () => {
    const want = WORDS.filter(canHandOver);
    const hanzi = want.map(w => w.hanzi);
    for (const bad of ['一共', '饭店', '商店', '超市', '服务员', '东西', '要', '买', '贵', '件', '多少']) expect(hanzi).not.toContain(bad);
    for (const good of ['面', '茶', '衣服', '手机', '书', '果汁']) expect(hanzi).toContain(good);
    for (const w of want) {
      expect(w.tags.some(t => ['place', 'money', 'work', 'verb', 'adjective', 'measure', 'number'].includes(t))).toBe(false);
    }
  });
});
