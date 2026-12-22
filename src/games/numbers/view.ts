import { art } from '../../art/ui';
import { listening, say, sfx } from '../../core/audio';
import { h, svg, topBar } from '../../ui/dom';
import type { App, Screen } from '../../ui/router';
import { showSummary } from '../../ui/summary';
import {
  answerRound, applyRound, matches, PASS_MARK, ROUND_SIZE, startRound, timeLimitMs,
  type Level, type Question, type Round, type Value,
} from './logic';

/** How long a right answer stays marked before the next question. */
const RIGHT_MS = 600;
/** Longest answer the till takes: six digits and one to spare. */
const MAX_TYPED = 7;

interface NumbersHook {
  /** The right choice of the pick question on screen, or null. */
  answerIndex(): number | null;
  round(): Round | null;
}
declare global { interface Window { __numbers?: NumbersHook } }

const testMode = () => new URLSearchParams(location.search).get('test') === '1';

interface LevelInfo { level: Level; name: string; range: string; sample: string }

const LEVELS: LevelInfo[] = [
  { level: 1, name: 'Zero to ten', range: '0 – 10', sample: '零 一 二 … 十' },
  { level: 2, name: 'Tens', range: '11 – 99', sample: '九十九' },
  { level: 3, name: 'Hundreds', range: '100 – 999', sample: '三百零五' },
  { level: 4, name: 'Thousands', range: '1,000 – 9,999', sample: '两千' },
  { level: 5, name: 'Ten thousands', range: '10,000 – 999,999', sample: '十二万' },
  { level: 6, name: 'Prices and times', range: '3.5 块 · 3:30', sample: '三块五 · 三点半' },
];

interface Play { stop(): void; round(): Round; question(): Question | null }

export const numbersScreen: Screen = (root, app) => {
  let play: Play | null = null;

  const toLevels = () => {
    play?.stop();
    play = null;
    showLevels(root, app, start);
  };
  const start = (level: Level): void => {
    play?.stop();
    play = playRound(root, app, level, toLevels, start);
  };
  toLevels();

  if (testMode()) {
    window.__numbers = {
      answerIndex: () => play?.question()?.answerIndex ?? null,
      round: () => play?.round() ?? null,
    };
  }

  return () => {
    play?.stop();
    play = null;
    if (testMode()) delete window.__numbers;
  };
};

// ---------- shared pieces ----------

/** Whole numbers with thousands separators; prices and times as they are typed. */
function shownDigits(value: Value, digits: string): string {
  return value.type === 'int' ? value.n.toLocaleString('en-US') : digits;
}

/** The digits of a value for display; a price carries a small 块 so it does not read as a plain number. */
function digitsNode(q: { value: Value; digits: string }, cls: string): HTMLElement {
  const el = h('span', { class: `nm-digits ${cls}` }, shownDigits(q.value, q.digits));
  if (q.value.type === 'price') el.append(h('span', { class: 'nm-unit', lang: 'zh-CN' }, ' 块'));
  return el;
}

/** Font step for a run of characters, so the longest readings still fit one line. */
const sizeClass = (text: string): string => {
  const n = Array.from(text).length;
  return n <= 3 ? 'is-xl' : n <= 5 ? 'is-l' : n <= 7 ? 'is-m' : n <= 9 ? 'is-s' : 'is-xs';
};

// ---------- level list ----------

function showLevels(root: HTMLElement, app: App, start: (level: Level) => void): void {
  const { level: open, best } = app.save.numbers;

  const rows = LEVELS.map(info => {
    const locked = info.level > open;
    const score = best[info.level - 1] ?? 0;
    const detail = locked
      ? h('span', { class: 'nm-level-detail' }, `Get ${PASS_MARK} of ${ROUND_SIZE} on level ${info.level - 1}`)
      : h('span', { class: 'nm-level-detail' },
        h('span', { class: 'nm-level-range' }, info.range),
        h('span', { class: 'nm-level-sample', lang: 'zh-CN' }, info.sample));
    const side = locked
      ? svg(art('lock', 30), 'art-wrap nm-level-side')
      : h('span', { class: `nm-level-best nm-level-side${score >= PASS_MARK ? ' is-passed' : ''}`, 'aria-label': `Best ${score} of ${ROUND_SIZE}` },
        h('span', { class: 'nm-level-best-label' }, 'Best'), `${score} / ${ROUND_SIZE}`);
    const row = h('button', {
      class: 'nm-level', 'data-testid': `numbers-level-${info.level}`, 'data-locked': String(locked), disabled: locked,
    },
      h('span', { class: 'nm-level-num' }, String(info.level)),
      h('span', { class: 'nm-level-text' }, h('span', { class: 'nm-level-name' }, info.name), detail),
      side);
    if (!locked) row.addEventListener('click', () => start(info.level));
    return row;
  });

  root.replaceChildren(h('main', { class: 'screen screen-numbers-levels', 'data-testid': 'numbers-screen' },
    topBar('数字 Numbers', () => app.go('menu')),
    h('section', { class: 'nm-intro' },
      svg(art('cardNumbers', 84), 'art-wrap nm-intro-art'),
      h('p', { class: 'nm-intro-text' },
        h('strong', {}, 'Ring it up at the till.'),
        ` Hear it, read it or pick it. ${PASS_MARK} of ${ROUND_SIZE} opens the next level.`)),
    h('div', { class: 'nm-levels' }, ...rows)));
}

// ---------- a round ----------

type Phase = 'ask' | 'right' | 'wrong' | 'done';
/** New buttons ignore taps this long, so a tap aimed at the keypad cannot dismiss what just appeared under it. */
const GUARD_MS = 450;

function playRound(root: HTMLElement, app: App, level: Level, toLevels: () => void, start: (level: Level) => void): Play {
  let round = startRound(level, app.rng, listening(app.save));
  let phase: Phase = 'ask';
  let question: Question | null = null;   // the one on screen; `round.current` moves on as soon as it is answered
  let shown = 0;                           // counts questions put on screen, for `data-n`
  let typed = '';
  let stopped = false;
  let limit = 0, advance = 0;              // timer ids
  let left = 0, startedAt = 0;             // what remains of the question's time, and when the clock last started
  let opened = false;                      // this round opened the next level
  // parts of the question on screen that change while it is up
  let main: HTMLElement | null = null;
  let typedEl: HTMLElement | null = null;
  let okKey: HTMLButtonElement | null = null;
  let barEl: HTMLElement | null = null;
  let answerSlot: HTMLElement | null = null;

  const startClock = () => {
    if (limit || left <= 0) return;
    startedAt = app.now();
    limit = window.setTimeout(() => { limit = 0; left = 0; settle(false, null); }, left);
    barEl?.classList.remove('is-paused');
  };
  const pauseClock = () => {
    if (!limit) return;
    window.clearTimeout(limit);
    limit = 0;
    left = Math.max(1, left - (app.now() - startedAt));
    barEl?.classList.add('is-paused');
  };
  let guard = 0;
  const clearTimers = () => {
    window.clearTimeout(limit);
    window.clearTimeout(advance);
    window.clearTimeout(guard);
    limit = 0; advance = 0; guard = 0;
  };
  /** Disables freshly shown buttons for a moment (see GUARD_MS). */
  const holdOff = (buttons: HTMLButtonElement[]) => {
    for (const b of buttons) b.disabled = true;
    window.clearTimeout(guard);
    guard = window.setTimeout(() => { guard = 0; for (const b of buttons) b.disabled = false; }, GUARD_MS);
  };

  // the question's time does not run while the app is in the background
  const onVisibility = () => {
    if (phase !== 'ask' || stopped) return;
    if (document.visibilityState === 'hidden') pauseClock(); else startClock();
  };
  document.addEventListener('visibilitychange', onVisibility);

  const KEYS: Record<string, string> = { Backspace: 'del', Delete: 'del', Enter: 'ok', '.': '.', ':': ':' };
  const onKeydown = (ev: KeyboardEvent) => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (phase === 'wrong' && ev.key === 'Enter') { ev.preventDefault(); next(); return; }
    const key = /^\d$/.test(ev.key) ? ev.key : KEYS[ev.key];
    if (!key || !typedEl) return;
    ev.preventDefault();
    press(key);
  };
  document.addEventListener('keydown', onKeydown);

  const stop = () => {
    stopped = true;
    clearTimers();
    document.removeEventListener('visibilitychange', onVisibility);
    document.removeEventListener('keydown', onKeydown);
  };

  const speak = () => { if (question) say(question.reading.hanzi, app.save); };

  /** A listening question needs a voice now, not only when the round began. */
  const kindNow = (q: Question) => (q.kind === 'listen' && !listening(app.save) ? 'read' : q.kind);

  function press(key: string): void {
    if (phase !== 'ask' || !question || !typedEl) return;
    if (key === 'ok') { if (typed) settle(matches(question.value, typed), typed); return; }
    if (key === 'del') typed = typed.slice(0, -1);
    else if (typed.length >= MAX_TYPED) return;
    else if (key === '.' || key === ':') {
      // one separator, and only where level 6 has a use for it
      if (level !== 6 || /[.:]/.test(typed) || (key === ':' && typed === '')) return;
      typed += key;
    } else typed += key;
    typedEl.textContent = typed;
    typedEl.classList.toggle('is-empty', typed === '');
    if (okKey) okKey.disabled = typed === '';
  }

  /** Records the answer to the question on screen: what was typed, or the choice tapped, or neither when time ran out. */
  function settle(correct: boolean, given: string | null, chosen?: number): void {
    if (phase !== 'ask' || !question || stopped) return;
    const timedOut = !correct && given === null && chosen === undefined;
    clearTimers();
    barEl?.classList.add('is-paused');
    phase = correct ? 'right' : 'wrong';
    main?.setAttribute('data-state', phase);
    round = answerRound(round, correct);
    if (round.done) {
      const before = app.save.numbers.level;
      app.update(s => applyRound(s, round));
      opened = app.save.numbers.level > before;
    }
    answerSlot?.querySelectorAll('button').forEach(b => { b.disabled = true; });
    if (chosen !== undefined) {
      answerSlot?.querySelector(`[data-testid="numbers-choice-${chosen}"]`)?.classList.add(correct ? 'is-right' : 'is-wrong');
    }
    if (correct) {
      sfx('right', app.save);
      typedEl?.classList.add('is-right');
      advance = window.setTimeout(() => { advance = 0; next(); }, RIGHT_MS);
      return;
    }
    sfx('wrong', app.save);
    speak();
    const picked = chosen !== undefined ? question.choices?.[chosen]?.hanzi ?? null : null;
    showFeedback(timedOut ? 'Time is up' : 'Not quite', given !== null ? ['You typed ', given] : picked !== null ? ['You picked ', picked] : null);
  }

  function showFeedback(label: string, given: [string, string] | null): void {
    if (!question || !answerSlot) return;
    const q = question;
    const nextBtn = h('button', { class: 'btn btn-primary nm-next', 'data-testid': 'numbers-next' }, round.done ? 'Finish' : 'Next');
    nextBtn.addEventListener('click', next);
    holdOff([nextBtn]);
    const actions = h('div', { class: 'nm-feedback-actions' });
    if (listening(app.save)) {
      const hear = h('button', { class: 'btn-icon', 'data-testid': 'numbers-feedback-hear', 'aria-label': 'Hear it again' }, svg(art('speaker', 30)));
      hear.addEventListener('click', speak);
      actions.append(hear);
    }
    actions.append(nextBtn);
    answerSlot.replaceChildren(h('section', { class: 'nm-feedback', 'data-testid': 'numbers-feedback', role: 'status' },
      h('p', { class: 'nm-feedback-label' }, label),
      digitsNode(q, 'nm-feedback-digits'),
      h('p', { class: `nm-feedback-hanzi ${sizeClass(q.reading.hanzi)}`, lang: 'zh-CN' }, q.reading.hanzi),
      h('p', { class: 'pinyin nm-feedback-pinyin' }, q.reading.pinyin),
      ...(given ? [h('p', { class: 'nm-feedback-given' }, given[0], h('span', { class: 'nm-given', lang: 'zh-CN' }, given[1]))] : []),
      actions));
  }

  function next(): void {
    if (stopped || phase === 'ask' || phase === 'done' || guard) return;
    clearTimers();
    if (round.done) finish(); else showQuestion();
  }

  function promptFor(q: Question, kind: string): HTMLElement {
    if (kind === 'listen') {
      const hear = h('button', { class: 'nm-hear', 'data-testid': 'numbers-hear', 'aria-label': 'Hear it again' },
        svg(art('speaker', 56)), h('span', { class: 'nm-hear-label' }, 'Hear again'));
      hear.addEventListener('click', speak);
      return h('section', { class: 'nm-prompt', 'data-testid': 'numbers-prompt' },
        h('p', { class: 'nm-ask' }, 'Listen, then type the number'), hear);
    }
    if (kind === 'pick') {
      return h('section', { class: 'nm-prompt', 'data-testid': 'numbers-prompt' },
        h('p', { class: 'nm-ask' }, 'Pick the characters'),
        digitsNode(q, `nm-prompt-digits ${sizeClass(shownDigits(q.value, q.digits))}`));
    }
    return h('section', { class: 'nm-prompt', 'data-testid': 'numbers-prompt' },
      h('p', { class: 'nm-ask' }, 'Type the number'),
      h('p', { class: `nm-prompt-hanzi ${sizeClass(q.reading.hanzi)}`, lang: 'zh-CN' }, q.reading.hanzi),
      ...(app.save.settings.pinyin === 'always' ? [h('p', { class: 'pinyin nm-prompt-pinyin' }, q.reading.pinyin)] : []));
  }

  function choicesFor(q: Question): HTMLElement {
    const withPinyin = app.save.settings.pinyin === 'always';
    const buttons = (q.choices ?? []).map((c, i) => {
      const b = h('button', { class: 'choice nm-choice', 'data-testid': `numbers-choice-${i}` },
        h('span', { class: 'nm-choice-hanzi', lang: 'zh-CN' }, c.hanzi),
        ...(withPinyin ? [h('span', { class: 'pinyin nm-choice-pinyin' }, c.pinyin)] : []));
      b.addEventListener('click', () => settle(i === q.answerIndex, null, i));
      return b;
    });
    return h('div', { class: `nm-choices${level <= 3 ? ' is-grid' : ''}`, 'data-testid': 'numbers-choices' }, ...buttons);
  }

  function tillFor(): HTMLElement {
    typedEl = h('output', { class: 'nm-typed is-empty', 'data-testid': 'numbers-typed', 'aria-label': 'Your answer' });
    const key = (id: string, label: Node | string, value: string, cls = ''): HTMLButtonElement => {
      const b = h('button', { class: `nm-key ${cls}`.trim(), 'data-testid': `numbers-key-${id}` }, label);
      b.addEventListener('click', () => press(value));
      return b;
    };
    const digit = (d: number) => key(String(d), String(d), String(d));
    const del = key('del', svg(art('back', 30)), 'del', 'nm-key-del');
    del.setAttribute('aria-label', 'Delete');
    okKey = key('ok', 'OK', 'ok', 'nm-key-ok');
    okKey.disabled = true;
    const keys = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(digit);
    if (level === 6) {
      okKey.classList.add('is-wide');
      keys.push(key('dot', '.', '.', 'nm-key-mark'), digit(0), key('colon', ':', ':', 'nm-key-mark'), del, okKey);
    } else {
      keys.push(del, digit(0), okKey);
    }
    return h('section', { class: 'nm-till' },
      h('div', { class: 'nm-display' }, typedEl),
      h('div', { class: 'nm-keypad', 'data-testid': 'numbers-keypad' }, ...keys));
  }

  function showQuestion(): void {
    const q = round.current;
    if (!q) { finish(); return; }
    question = q;
    phase = 'ask';
    typed = '';
    typedEl = null; okKey = null;
    shown++;
    const kind = kindNow(q);
    const total = ROUND_SIZE + round.missed.length;

    barEl = h('span', { class: 'nm-timer-bar' });
    barEl.style.animationDuration = `${timeLimitMs(level)}ms`;
    answerSlot = h('div', { class: 'nm-answer' }, kind === 'pick' ? choicesFor(q) : tillFor());
    main = h('main', {
      class: 'screen screen-numbers', 'data-testid': 'numbers-question',
      'data-digits': q.digits, 'data-kind': kind, 'data-state': 'ask', 'data-n': String(shown),
    },
      topBar(`Level ${level}`, toLevels),
      h('div', { class: 'nm-status' },
        h('span', { class: 'nm-progress', 'data-testid': 'numbers-progress' }, `${round.asked + 1} / ${total}`),
        h('span', { class: 'nm-timer', 'aria-hidden': 'true' }, barEl)),
      promptFor(q, kind),
      answerSlot);
    root.replaceChildren(main);

    clearTimers();
    left = timeLimitMs(level);
    if (document.visibilityState === 'hidden') barEl.classList.add('is-paused'); else startClock();
    if (kind === 'listen') speak();
  }

  function finish(): void {
    clearTimers();
    phase = 'done';
    question = null;
    main = null; typedEl = null; okKey = null; barEl = null; answerSlot = null;
    const passed = round.firstTry >= PASS_MARK;
    const best = app.save.numbers.best[level - 1] ?? round.firstTry;
    if (passed) sfx('win', app.save);
    const goNext = passed && level < 6;
    const lines: (string | Node)[] = [];
    if (passed) lines.push(`${round.firstTry} / ${ROUND_SIZE} right first time`);
    lines.push(`Best ${best} / ${ROUND_SIZE}`);
    if (opened) lines.push('Next level opened');
    else if (!passed && level < 6 && app.save.numbers.level <= level) lines.push(`Get ${PASS_MARK} of ${ROUND_SIZE} to open level ${level + 1}`);
    if (round.missed.length) {
      lines.push(h('div', { class: 'nm-missed', 'data-testid': 'numbers-missed' },
        h('h2', { class: 'section-title' }, 'Numbers to practise'),
        ...round.missed.map(q => h('p', { class: 'nm-missed-row' },
          digitsNode(q, 'nm-missed-digits'),
          h('span', { class: 'nm-missed-hanzi', lang: 'zh-CN' }, q.reading.hanzi),
          h('span', { class: 'pinyin' }, q.reading.pinyin)))));
    }
    showSummary(root, {
      title: passed ? `Level ${level} passed` : `Level ${level}: ${round.firstTry} / ${ROUND_SIZE}`,
      lines,
      missed: [],
      againLabel: goNext ? 'Next level' : undefined,
      onAgain: () => {
        if (stopped) return;
        if (goNext) { start((level + 1) as Level); return; }
        round = startRound(level, app.rng, listening(app.save));
        opened = false;
        showQuestion();
      },
      onMenu: () => app.go('menu'),
    });
    holdOff(Array.from(root.querySelectorAll<HTMLButtonElement>('[data-testid="summary-again"], [data-testid="summary-menu"]')));
  }

  showQuestion();
  return { stop, round: () => round, question: () => question };
}
