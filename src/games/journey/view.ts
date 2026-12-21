import { mapArt, mapNodeArt, pennantArt, type NodeState } from '../../art/journey';
import { art } from '../../art/ui';
import { listening, say, sfx } from '../../core/audio';
import { checkRefunder, distractors, pickWords, type Pick, type Session } from '../../core/picker';
import { markTaught, record } from '../../core/progress';
import type { Word } from '../../core/types';
import { WORD_BY_ID } from '../../core/words';
import { h, svg, topBar } from '../../ui/dom';
import type { App, Screen } from '../../ui/router';
import { showSummary } from '../../ui/summary';
import { answer, applyResult, buildStage, finishGate, startStage, stars, timeout, type Encounter, type JourneyDeps, type StageRun } from './encounters';
import { encounterView, type View } from './encounterViews';
import { STAGES, type StageDef } from './stages';

/** How long right/wrong feedback stays before the next encounter. */
const FEEDBACK_MS = 900;
const HEARTS = 3;

interface JourneyHook {
  encounter(): Encounter | null;
  correctChoice(): string | number | null;
  wrongChoice(): string | number | null;
  run(): StageRun | null;
  /** Every encounter of the stage, gate included. */
  encounters(): Encounter[];
  /** The encounter or gate round now waiting for an answer. */
  target(): Encounter | null;
  /** Milliseconds left on the running gate round's timer. */
  timeLeft(): number | null;
}
declare global { interface Window { __journey?: JourneyHook } }

const testMode = () => new URLSearchParams(location.search).get('test') === '1';

interface Stage {
  encounter(): Encounter | null;
  /** The encounter, gate round or bridge step now waiting for an answer. */
  target(): { enc: Encounter; step: number } | null;
  run(): StageRun;
  all(): Encounter[];
  timeLeft(): number | null;
  pause(): void;
  stop(): void;
}

export const journeyScreen: Screen = (root, app) => {
  let stage: Stage | null = null;
  const onVisibility = () => { if (document.visibilityState === 'hidden') stage?.pause(); };
  document.addEventListener('visibilitychange', onVisibility);

  const toMap = () => {
    stage?.stop();
    stage = null;
    showMap(root, app, n => { stage = playStage(root, app, STAGES[n - 1], toMap); });
  };
  toMap();

  if (testMode()) {
    window.__journey = {
      encounter: () => stage?.encounter() ?? null,
      correctChoice: () => { const t = stage?.target(); return t ? correctOf(t.enc, t.step) : null; },
      wrongChoice: () => { const t = stage?.target(); return t ? wrongOf(t.enc, t.step) : null; },
      run: () => stage?.run() ?? null,
      encounters: () => stage?.all() ?? [],
      target: () => stage?.target()?.enc ?? null,
      timeLeft: () => stage?.timeLeft() ?? null,
    };
  }

  return () => {
    stage?.stop();
    stage = null;
    document.removeEventListener('visibilitychange', onVisibility);
    if (testMode()) delete window.__journey;
  };
};

/** The answer an encounter (or bridge step) is waiting for, as its `data-choice` value. */
function correctOf(enc: Encounter, step: number): string | number | null {
  switch (enc.type) {
    case 'signpost': return enc.goal.id;
    case 'eavesdrop': return enc.word.id;
    case 'swap': return enc.want.id;
    case 'toneBridge': return enc.steps[step]?.answer ?? null;
    default: return null;
  }
}

function wrongOf(enc: Encounter, step: number): string | number | null {
  const right = correctOf(enc, step);
  switch (enc.type) {
    case 'signpost': return enc.signs.find(w => w.id !== right)?.id ?? null;
    case 'eavesdrop': return enc.options.find(w => w.id !== right)?.id ?? null;
    case 'swap': return enc.pack.find(w => w.id !== right)?.id ?? null;
    case 'toneBridge': { const s = enc.steps[step]; return s ? (s.answer + 1) % s.planks.length : null; }
    default: return null;
  }
}

/** The word an encounter is about, for the feedback strip. */
function wordOf(enc: Encounter, step: number): Word | undefined {
  switch (enc.type) {
    case 'signpost': return enc.goal;
    case 'eavesdrop': return enc.word;
    case 'swap': return enc.want;
    case 'toneBridge': return enc.steps[step]?.word;
    case 'gift': return enc.word;
    default: return undefined;
  }
}

// ---------- map ----------

const MAP_W = 358, ROW = 100, MAP_H = ROW * 12 + 60;
const XS = [0.27, 0.72, 0.3, 0.7, 0.26, 0.73, 0.3, 0.7, 0.27, 0.72, 0.3, 0.7];
const NODE_PTS: [number, number][] = STAGES.map((_, i) => [Math.round(XS[i] * MAP_W), MAP_H - 70 - i * ROW]);

function nodeState(app: App, n: number): NodeState {
  const { stage, stars: got } = app.save.journey;
  if (n > stage) return 'locked';
  if ((got[n - 1] ?? 0) > 0) return 'completed';
  return n === stage ? 'current' : 'open';
}

function starRow(count: number, size: number): HTMLElement {
  return h('span', { class: 'jr-stars', 'aria-label': `${count} of 3 stars` },
    ...[0, 1, 2].map(i => svg(art(i < count ? 'star' : 'starEmpty', size))));
}

function showMap(root: HTMLElement, app: App, start: (n: number) => void): void {
  const { journey } = app.save;
  const total = journey.stars.reduce((a, b) => a + (b || 0), 0);
  let current: HTMLElement | null = null;

  const stops = STAGES.map((s, i) => {
    const state = nodeState(app, s.n);
    const got = journey.stars[i] ?? 0;
    const [x, y] = NODE_PTS[i];
    const left = x < MAP_W / 2;
    const pos = left
      ? `left:calc(${((x / MAP_W) * 100).toFixed(2)}% - 32px)`
      : `right:calc(${(100 - (x / MAP_W) * 100).toFixed(2)}% - 32px)`;
    const btn = h('button', {
      class: `jr-stop jr-stop-${left ? 'left' : 'right'} is-${state}`,
      style: `${pos};top:calc(${((y / MAP_H) * 100).toFixed(2)}% - 32px)`,
      'data-stage': String(s.n), 'data-locked': String(state === 'locked'), 'data-stars': String(got),
      disabled: state === 'locked',
      'aria-label': `Stage ${s.n}: ${s.name}${state === 'locked' ? ', locked' : `, ${got} stars`}`,
    },
    h('span', { class: 'jr-node' }, svg(mapNodeArt(state, 64)),
      state === 'locked' ? svg(art('lock', 28), 'art-wrap jr-node-lock') : h('span', { class: 'jr-node-n' }, String(s.n)),
      ...(state === 'current' ? [svg(pennantArt(26), 'art-wrap jr-pennant')] : [])),
    h('span', { class: 'jr-label' },
      h('span', { class: 'jr-label-n' }, `Stage ${s.n}`),
      h('span', { class: 'jr-label-name' }, s.name),
      ...(state === 'locked' ? [] : [starRow(got, 18)])));
    if (state !== 'locked') btn.addEventListener('click', () => start(s.n));
    if (state === 'current' || (!current && state !== 'locked' && s.n === journey.stage)) current = btn;
    return btn;
  });

  root.replaceChildren(h('main', { class: 'screen screen-journey-map', 'data-testid': 'journey-screen' },
    topBar('Journey', () => app.go('menu')),
    h('div', { class: 'jr-map-head' },
      h('div', { class: 'chip' }, h('span', { class: 'jr-chip-label' }, 'Stage'), h('span', {}, `${journey.stage} / 12`)),
      h('div', { class: 'chip', 'aria-label': `${total} stars` }, svg(art('star', 26)), h('span', {}, `${total} / 36`))),
    h('div', { class: 'jr-map', 'data-testid': 'journey-map', style: `aspect-ratio:${MAP_W}/${MAP_H}` },
      svg(mapArt(MAP_W, MAP_H, NODE_PTS), 'art-wrap jr-map-art'),
      ...stops)));

  window.scrollTo(0, 0);
  const focus = current ?? stops[Math.min(11, journey.stage - 1)];
  focus?.scrollIntoView?.({ block: 'center' });
}

// ---------- a stage ----------

function showEmpty(root: HTMLElement, def: StageDef, toMap: () => void): void {
  const back = h('button', { class: 'btn btn-primary', 'data-testid': 'no-words-back' }, 'Back to the map');
  back.addEventListener('click', toMap);
  const bar = topBar(`Stage ${def.n}`, toMap);
  mapBack(bar);
  root.replaceChildren(h('main', { class: 'screen screen-journey', 'data-testid': 'journey-screen' }, bar,
    h('section', { class: 'panel' },
      h('h2', { class: 'dialog-title' }, 'No words here yet'),
      h('p', { class: 'dialog-text' }, 'No words to practise right now.'),
      back)));
}

/** Inside a stage the top bar's back button returns to the map. */
function mapBack(bar: HTMLElement): void {
  const back = bar.querySelector('[data-testid=back-to-menu]');
  back?.setAttribute('data-testid', 'back-to-map');
  back?.setAttribute('aria-label', 'Back to the map');
}

function playStage(root: HTMLElement, app: App, def: StageDef, toMap: () => void): Stage {
  const session: Session = { newCount: 0 };
  const refund = checkRefunder(session);
  const now = () => app.now();
  const deps: JourneyDeps = {
    // the stage's own set first, then earlier sets to fill up
    picks: n => {
      const own = pickWords(app.save, session, n, now(), app.rng, w => w.set === def.set);
      const have = new Set(own.map(p => p.word.id));
      const more: Pick[] = own.length < n
        ? pickWords(app.save, session, n - own.length, now(), app.rng, w => w.set <= def.set && !have.has(w.id))
        : [];
      return refund.picked([...own, ...more]);
    },
    distract: (w, n) => distractors(w, n, app.save, app.rng, x => x.set <= def.set),
    rng: app.rng,
    listening: listening(app.save),
  };
  const encounters = buildStage(def, deps);
  let run = startStage();
  let step = 0, round = 0;
  let ready = false, done = false, paused = false;
  let feedbackTimer = 0, raf = 0, last: number | null = null;
  let timeLeft = 0;
  let overlay: HTMLElement | null = null;
  const missed = new Set<string>();
  const pinyinMode = app.save.settings.pinyin;

  const stageApi: Stage = {
    encounter: () => (done ? null : encounters[run.index] ?? null),
    target: () => {
      const enc = encounters[run.index];
      if (done || !enc) return null;
      if (enc.type === 'gate') return enc.rounds[round] ? { enc: enc.rounds[round], step: 0 } : null;
      return { enc, step };
    },
    run: () => run,
    all: () => encounters,
    timeLeft: () => (encounters[run.index]?.type === 'gate' ? timeLeft : null),
    pause,
    stop,
  };
  if (encounters.length === 0) { showEmpty(root, def, toMap); return stageApi; }

  // ---------- DOM ----------
  const hearts = h('div', { class: 'jr-hearts', 'data-testid': 'hearts', 'aria-label': 'Hearts' });
  const trail = h('div', { class: 'jr-trail', 'aria-label': 'Progress' });
  const slot = h('div', { class: 'jr-slot' });
  const bar = topBar(def.name, toMap);
  mapBack(bar);
  const screen = h('main', { class: 'screen screen-journey', 'data-testid': 'journey-screen', 'data-scene': def.scene },
    bar,
    h('div', { class: 'jr-status' }, hearts, trail),
    slot);
  root.replaceChildren(screen);

  const view: View = {
    scene: def.scene,
    listening: deps.listening,
    pinyin: w => pinyinMode === 'always' || (pinyinMode === 'mistake' && missed.has(w.id)),
    choicePinyin: pinyinMode === 'always',
    say: w => say(w.hanzi, app.save),
    choose: c => choose(c),
    ok: () => gotIt(),
  };

  let shownHearts = -1;
  function renderStatus(): void {
    if (run.hearts !== shownHearts) {
      const lost = shownHearts > run.hearts;
      shownHearts = run.hearts;
      hearts.dataset.hearts = String(Math.max(0, run.hearts));
      hearts.replaceChildren(...Array.from({ length: HEARTS }, (_, i) =>
        svg(art(i < run.hearts ? 'heart' : 'heartEmpty', 30), i === run.hearts && lost ? 'art-wrap jr-heart-lost' : 'art-wrap')));
    }
    trail.replaceChildren(...encounters.map((_, i) =>
      h('span', { class: `jr-dot${i < run.index ? ' is-done' : i === run.index ? ' is-here' : ''}` })));
  }

  let el: HTMLElement | null = null;
  function show(): void {
    const enc = encounters[run.index];
    if (!enc) { end(); return; }
    el = encounterView(enc, { step, round }, view);
    slot.replaceChildren(el);
    renderStatus();
    window.scrollTo(0, 0);
    ready = true;
    el.dataset.ready = 'true';
    const target = stageApi.target()?.enc;
    if (target?.type === 'gift') say(target.word.hanzi, app.save);
    else if (target?.type === 'eavesdrop' && !target.silent) say(target.word.hanzi, app.save);
    else if (target?.type === 'toneBridge') say(target.steps[step].word.hanzi, app.save);
    if (enc.type === 'gate') {
      startTimer(enc.msPerRound);
      if (document.visibilityState === 'hidden') pause();   // the page was hidden during the feedback before this round
    }
  }

  function lock(): void {
    ready = false;
    if (el) el.dataset.ready = 'false';
  }

  function gotIt(): void {
    const enc = encounters[run.index];
    if (!ready || paused || done || enc?.type !== 'gift') return;
    lock();
    app.update(s => markTaught(s, enc.word.id, app.now()));
    run = answer(run, enc, 'ok').run;
    sfx('pop', app.save);
    show();
  }

  function recordNew(before: StageRun): void {
    const at = app.now();
    for (const r of run.results.slice(before.results.length)) {
      if (!r.correct) missed.add(r.wordId);
      refund.answered(r.wordId, r.correct);
      app.update(s => record(s, r.wordId, r.correct, at));
    }
  }

  function choose(choice: string | number): void {
    const t = stageApi.target();
    if (!ready || paused || done || !t) return;
    lock();
    stopTimer();
    const before = run;
    const right = correctOf(t.enc, t.step);
    const r = answer(run, t.enc, choice, t.step);
    run = r.run;
    recordNew(before);
    moveOn(t.enc, r.advance);
    feedback(t.enc, t.step, r.correct, choice, right);
  }

  function onTimeout(): void {
    const t = stageApi.target();
    if (!ready || done || !t) return;
    lock();
    const before = run;
    run = timeout(run, t.enc).run;
    recordNew(before);
    moveOn(t.enc, true);
    feedback(t.enc, t.step, false, null, correctOf(t.enc, t.step), true);
  }

  function feedback(enc: Encounter, at: number, correct: boolean, chosen: string | number | null, right: string | number | null, late = false): void {
    sfx(correct ? 'right' : 'wrong', app.save);
    if (el) {
      if (right !== null) el.querySelector(`[data-choice="${right}"]`)?.classList.add('is-right');
      if (!correct && chosen !== null) el.querySelector(`[data-choice="${chosen}"]`)?.classList.add('is-wrong');
      if (!correct) { el.classList.remove('is-shake'); void el.offsetWidth; el.classList.add('is-shake'); }
      const w = wordOf(enc, at);
      const strip = correct
        ? h('div', { class: 'jr-feedback is-right', 'data-testid': 'feedback', role: 'status' },
          h('span', { class: 'jr-feedback-big', lang: 'zh-CN' }, '对！'), h('span', { class: 'jr-feedback-label' }, 'Right'))
        : h('div', { class: 'jr-feedback is-wrong', 'data-testid': 'feedback', role: 'status' },
          h('span', { class: 'jr-feedback-label' }, late ? 'Too slow. It was' : 'It was'),
          ...(w ? [h('span', { class: 'hanzi jr-feedback-hanzi', lang: 'zh-CN' }, w.hanzi),
            ...(pinyinMode === 'never' ? [] : [h('span', { class: 'pinyin' }, w.pinyin)]),
            h('span', { class: 'jr-feedback-en' }, w.english)] : []));
      (el.querySelector('.jr-goal') ?? el.querySelector('.jr-scene') ?? el).append(strip);
    }
    renderStatus();
    feedbackTimer = window.setTimeout(next, FEEDBACK_MS);
  }

  /** After an answer: the next gate round or bridge step (the logic already moved the top-level index). */
  function moveOn(answered: Encounter, advance: boolean): void {
    if ('inGate' in answered && answered.inGate) round++;
    else if (answered.type === 'toneBridge') step = advance ? 0 : step + 1;
  }

  function next(): void {
    if (done) return;
    if (run.done === 'failed') { end(); return; }
    const enc = encounters[run.index];
    if (enc?.type === 'gate' && round >= enc.rounds.length) { run = finishGate(run); end(); return; }
    show();
  }

  // ---------- gate timer ----------
  function startTimer(total: number, left = total): void {
    timeLeft = left;
    last = null;
    cancelAnimationFrame(raf);
    const fill = () => el?.querySelector<HTMLElement>('.jr-timer-fill');
    const frame = (ts: number) => {
      if (done || paused || !ready) return;
      const dt = last === null ? 0 : Math.min(100, ts - last);
      last = ts;
      timeLeft -= dt;
      const f = fill();
      if (f) {
        const ratio = Math.max(0, timeLeft / total);
        f.style.width = `${(ratio * 100).toFixed(1)}%`;
        f.dataset.level = ratio > 0.5 ? 'ok' : ratio > 0.25 ? 'low' : 'out';
      }
      if (timeLeft <= 0) { onTimeout(); return; }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }
  function stopTimer(): void { cancelAnimationFrame(raf); }
  function timing(): boolean { return ready && encounters[run.index]?.type === 'gate'; }

  function pause(): void {
    if (paused || done || !timing()) return;
    paused = true;
    stopTimer();
    const go = h('button', { class: 'btn btn-primary', 'data-testid': 'resume' }, svg(art('play', 26)), 'Tap to continue');
    overlay = h('div', { class: 'overlay jr-paused', 'data-testid': 'paused', role: 'dialog', 'aria-label': 'Paused' },
      h('div', { class: 'dialog jr-paused-card' },
        h('h2', { class: 'dialog-title' }, 'Paused'),
        h('p', { class: 'dialog-text' }, 'The gate guard will wait for you.'),
        go));
    overlay.addEventListener('click', resume);
    screen.append(overlay);
  }

  function resume(): void {
    if (!paused || done) return;
    paused = false;
    overlay?.remove();
    overlay = null;
    const enc = encounters[run.index];
    if (enc?.type === 'gate') startTimer(enc.msPerRound, timeLeft);
  }

  function stop(): void {
    done = true;
    stopTimer();
    window.clearTimeout(feedbackTimer);
  }

  function end(): void {
    stop();
    const passed = run.done === 'passed';
    const got = stars(run);
    app.update(s => applyResult(s, def.n, run));
    sfx(passed ? 'win' : 'lose', app.save);
    const missedWords = [...new Set(run.results.filter(r => !r.correct).map(r => r.wordId))]
      .map(id => WORD_BY_ID[id]).filter((w): w is Word => !!w);
    showSummary(root, {
      title: passed ? `Stage ${def.n} cleared!` : `Stage ${def.n} failed`,
      lines: passed
        ? [def.name, `${got} of 3 stars`]
        : [def.name, 'Out of hearts. Try the stage again from the map.'],
      badge: h('span', { class: 'jr-summary-stars', 'data-testid': 'stage-stars', 'data-stars': String(got) }, starRow(got, 44)),
      missed: missedWords,
      againLabel: 'Continue',
      onAgain: toMap,
      onMenu: () => app.go('menu'),
      onHear: w => say(w.hanzi, app.save),
    });
  }

  show();
  return stageApi;
}
