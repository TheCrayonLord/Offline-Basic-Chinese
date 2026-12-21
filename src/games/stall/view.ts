import { art } from '../../art/ui';
import { customerArt, foodArt, type Mood } from '../../art/food';
import { awningArt, clockArt, noteArt } from '../../art/stall';
import { listening, say, sfx } from '../../core/audio';
import { numToHanzi, quantity } from '../../core/hanzi';
import { markTaught, record } from '../../core/progress';
import type { Word } from '../../core/types';
import { WORD_BY_ID, WORDS } from '../../core/words';
import { h, svg, topBar } from '../../ui/dom';
import type { App, Screen } from '../../ui/router';
import { showSummary } from '../../ui/summary';
import {
  addToTray, configFor, giveChange, removeFromTray, reply, serve, setClock, startDay, tickDay,
  type DayConfig, type DayEvent, type DayState,
} from './day';
import { changeChoices, type CustomerKind, type Order } from './orders';
import { missedIds, recordable } from './recording';
import { consumeIntroduction } from './shop';
import { showShop } from './shopView';

/** How long a served or departing customer stays in view before the logic moves on. */
const REACT_MS = 900;
const LIVES = 3;
const RUSH_FROM_DAY = 3;
const STRONG_LEVEL = 3;
const PINYIN_BY_HANZI = new Map<string, string>();
for (const w of WORDS) if (!PINYIN_BY_HANZI.has(w.hanzi)) PINYIN_BY_HANZI.set(w.hanzi, w.pinyin);

interface StallHook {
  order(): Order | null;
  state(): DayState | null;
  /** Every following customer is of this kind (null clears it). */
  force(kind: CustomerKind | null): void;
}
declare global { interface Window { __stall?: StallHook } }

const testMode = () => new URLSearchParams(location.search).get('test') === '1';

interface Run { state(): DayState; force(kind: CustomerKind | undefined): void; pause(): void; stop(): void }

export const stallScreen: Screen = (root, app) => {
  let run: Run | null = null;
  let forced: CustomerKind | undefined;
  const onVisibility = () => { if (document.visibilityState === 'hidden') run?.pause(); };
  document.addEventListener('visibilitychange', onVisibility);

  const begin = (rush: boolean) => {
    run?.stop();
    run = playDay(root, app, rush, forced, () => begin(true));
  };
  showStart(root, app, begin);

  if (testMode()) {
    window.__stall = {
      order: () => run?.state().order ?? null,
      state: () => run?.state() ?? null,
      force: kind => { forced = kind ?? undefined; run?.force(forced); },
    };
  }

  return () => {
    run?.stop();
    run = null;
    document.removeEventListener('visibilitychange', onVisibility);
    if (testMode()) delete window.__stall;
  };
};

// ---------- start screen ----------

function coinChip(value: number, testId: string): HTMLElement {
  return h('div', { class: 'chip stall-coins', 'aria-label': `${value} coins` },
    svg(art('coin', 26)), h('span', { 'data-testid': testId }, String(value)));
}

function showStart(root: HTMLElement, app: App, begin: (rush: boolean) => void): void {
  const { save } = app;
  const day = save.stall.day;
  const menu = configFor(save, false).menu;
  const start = h('button', { class: 'btn btn-primary stall-start', 'data-testid': 'start-day' },
    svg(art('play', 26)), `Open for day ${day}`);
  const rushOpen = day >= RUSH_FROM_DAY;
  const rush = h('button', { class: 'btn btn-paper stall-rush', 'data-testid': 'start-rush', disabled: !rushOpen },
    h('span', { class: 'stall-rush-title' }, 'Rush hour'),
    h('span', { class: 'stall-rush-sub' }, rushOpen ? `Best ${save.stall.rushBest} served` : `Opens on day ${RUSH_FROM_DAY}`));
  start.addEventListener('click', () => begin(false));
  rush.addEventListener('click', () => { if (rushOpen) begin(true); });

  root.replaceChildren(h('main', { class: 'screen screen-stall-start', 'data-testid': 'stall-screen' },
    topBar('Noodle Stall', () => app.go('menu')),
    h('section', { class: 'panel stall-hero' },
      svg(art('cardStall', 150), 'art-wrap stall-hero-art'),
      h('div', { class: 'stall-hero-row' },
        h('div', { class: 'chip' }, h('span', {}, 'Day'), h('span', { 'data-testid': 'day' }, String(day))),
        coinChip(save.coins, 'coins'))),
    h('h2', { class: 'section-title' }, 'On the menu'),
    h('div', { class: 'stall-preview' }, ...menu.map(w => h('div', { class: 'stall-preview-item' },
      svg(foodArt(w.stall!.icon, 44)), h('span', { class: 'hanzi', lang: 'zh-CN' }, w.hanzi)))),
    h('p', { class: 'screen-note' }, 'Listen to each order, put it on the tray and serve it before they lose patience.'),
    h('div', { class: 'stall-start-actions' }, start, rush)));
}

// ---------- a day at the stall ----------

function playDay(root: HTMLElement, app: App, rush: boolean, forced: CustomerKind | undefined, again: () => void): Run {
  const cfg: DayConfig = configFor(app.save, rush);
  if (forced) cfg.forceKind = forced;
  let state = startDay(cfg, app.rng);

  const day = app.save.stall.day;
  const pinyinMode = app.save.settings.pinyin;
  /** Icons shown for this day: words below strength 3 when the day opened. */
  const strong = new Set(cfg.menu.filter(w => (app.save.words[w.id]?.level ?? 0) >= STRONG_LEVEL).map(w => w.id));
  const missed = new Set<string>();

  let raf = 0, last: number | null = null;
  let paused = false, done = false;
  let overlay: HTMLElement | null = null;
  let holdMs = 0;                            // reaction time left before the logic ticks on
  let reaction: { mood: Mood; pay?: number } | null = null;
  let customerNo = 0;
  let shownOrder: Order | null = null;
  let newWord: string | null = null;         // the word being introduced by the current customer
  let pendingIntro: string[] = rush ? [] : [...(cfg.introduce ?? [])];
  let choices: { order: Order; amounts: number[] } | null = null;
  let penalised = false;                     // the current customer already recorded a miss

  // ---------- DOM ----------
  const pauseBtn = h('button', { class: 'btn-icon btn-icon-paper', 'data-testid': 'pause', 'aria-label': 'Pause' }, svg(art('pause', 28)));
  const lives = h('div', { class: 'stall-lives', 'data-testid': 'lives', 'aria-label': 'Customers you can still lose' });
  const coins = h('span', { 'data-testid': 'coins' }, String(app.save.coins));
  const dayChip = rush
    ? h('div', { class: 'chip stall-day' }, h('span', {}, 'Rush'), h('span', { class: 'stall-rush-count', 'data-testid': 'rush-served' }, '0'))
    : h('div', { class: 'chip stall-day' }, h('span', {}, 'Day'), h('span', { 'data-testid': 'day' }, String(day)));
  const customer = h('div', { class: 'stall-customer' });
  const bubble = h('button', { class: 'stall-bubble', 'data-testid': 'order-bubble', title: 'Tap to hear the order again' });
  const patience = h('div', { class: 'stall-patience-fill' });
  const pop = h('div', { class: 'stall-pop', hidden: true });
  const scene = h('section', { class: 'stall-scene' },
    svg(awningArt(), 'art-wrap stall-awning'),
    h('div', { class: 'stall-scene-row' }, customer, bubble),
    h('div', { class: 'stall-patience', 'aria-hidden': 'true' }, patience),
    pop);
  const trayItems = h('div', { class: 'stall-tray-items' });
  const trayCount = h('span', { class: 'stall-tray-count' });
  const tray = h('section', { class: 'stall-tray', 'aria-label': 'Tray' }, trayItems, trayCount);
  const controls = h('section', { class: 'stall-controls' });
  const serveBtn = h('button', { class: 'btn btn-primary stall-serve', 'data-testid': 'serve' }, 'Serve', h('span', { class: 'stall-serve-zh', lang: 'zh-CN' }, '上菜'));
  const screen = h('main', { class: 'screen screen-stall', 'data-testid': 'stall-screen' },
    topBar(rush ? 'Rush hour' : 'Noodle Stall', () => app.go('menu'), pauseBtn),
    h('div', { class: 'stall-status' }, dayChip, lives, h('div', { class: 'chip stall-coins', 'aria-label': 'Coins' }, svg(art('coin', 26)), coins)),
    scene, tray, controls, serveBtn);
  root.replaceChildren(screen);

  // ---------- helpers ----------
  const word = (id: string): Word | undefined => WORD_BY_ID[id];
  const showsPinyin = () => pinyinMode === 'always' || (pinyinMode === 'mistake' && state.showPinyin);
  const showsArt = (id: string) => !strong.has(id) || id === newWord;

  function itemFace(id: string, artSize: number): Node[] {
    const w = word(id);
    if (!w) return [];
    return [
      ...(showsArt(id) && w.stall ? [svg(foodArt(w.stall.icon, artSize), 'art-wrap stall-food-art')] : []),
      h('span', { class: 'hanzi stall-item-hanzi', lang: 'zh-CN' }, w.hanzi),
    ];
  }

  // ---------- rendering (each part rebuilt only when what it shows changes) ----------
  const sig: Record<string, string> = {};
  const changed = (part: string, key: string) => { if (sig[part] === key) return false; sig[part] = key; return true; };

  function mood(): Mood {
    if (reaction) return reaction.mood;
    const ratio = state.patienceLeft / cfg.patienceMs;
    return state.attempt === 2 || ratio < 0.35 ? 'worried' : 'calm';
  }

  function render(): void {
    const lost = Math.min(LIVES, state.lost);
    if (changed('lives', String(lost))) {
      lives.dataset.lives = String(LIVES - lost);
      lives.replaceChildren(...Array.from({ length: LIVES }, (_, i) =>
        svg(art(i < LIVES - lost ? 'heart' : 'heartEmpty', 32), i === LIVES - lost && lost > 0 ? 'art-wrap stall-heart-lost' : 'art-wrap')));
    }
    if (changed('coins', String(app.save.coins))) coins.textContent = String(app.save.coins);
    if (rush) dayChip.querySelector('.stall-rush-count')!.textContent = String(state.served);

    const m = mood();
    if (changed('customer', `${customerNo}|${m}|${shownOrder ? 1 : 0}`)) {
      customer.replaceChildren(...(shownOrder ? [svg(customerArt(customerNo + day * 7, m, 104))] : []));
      customer.dataset.mood = m;
    }

    const o = state.order ?? null;
    const pin = showsPinyin();
    if (changed('bubble', `${customerNo}|${o ? 1 : 0}|${pin}|${state.attempt}|${newWord}|${reaction?.mood}|${reaction?.pay}`)) renderBubble(o, pin);

    const ratio = o ? Math.max(0, state.patienceLeft / cfg.patienceMs) : 0;
    patience.style.width = `${(ratio * 100).toFixed(1)}%`;
    patience.dataset.level = ratio > 0.5 ? 'ok' : ratio > 0.25 ? 'low' : 'out';

    const active = state.phase === 'gap' || state.phase === 'over' ? controls.dataset.phase : state.phase;
    const trayShown = active !== 'reply';
    if (changed('tray', `${JSON.stringify(state.tray)}|${trayShown}|${state.phase === 'order'}`)) renderTray(trayShown);

    if (state.phase !== 'gap' && state.phase !== 'over') {
      const key = `${state.phase}|${customerNo}|${state.clockHour}|${pin}|${newWord}`;
      if (changed('controls', key)) renderControls();
    }
    serveBtn.hidden = active !== 'order' && active !== 'wait';
    serveBtn.disabled = (state.phase !== 'order' && state.phase !== 'wait') || (state.phase === 'order' && state.tray.length === 0);
  }

  function renderBubble(o: Order | null, pin: boolean): void {
    bubble.classList.toggle('is-empty', !o && !reaction);
    if (!o) {
      bubble.disabled = true;
      bubble.replaceChildren(...(reaction?.mood === 'happy'
        ? [h('span', { class: 'hanzi stall-order', lang: 'zh-CN' }, '谢谢！')]
        : reaction?.mood === 'gone' ? [h('span', { class: 'stall-bubble-note' }, 'They gave up and left.')] : []));
      return;
    }
    bubble.disabled = false;
    const kids: Node[] = [];
    if (newWord && word(newWord)) {
      const w = word(newWord)!;
      kids.push(h('span', { class: 'stall-new' }, h('span', { class: 'tag-new' }, 'New'), ` ${w.hanzi} · ${w.english}`));
    }
    kids.push(h('span', { class: 'hanzi stall-order', lang: 'zh-CN', 'data-testid': 'order-text' }, o.text));
    if (pin) kids.push(h('span', { class: 'pinyin stall-order-pinyin', 'data-testid': 'order-pinyin' }, o.pinyin));
    if (state.attempt === 2) kids.push(h('span', { class: 'stall-bubble-note' }, 'Not quite. One more try, for half pay.'));
    if (listening(app.save)) kids.push(svg(art('speaker', 30), 'art-wrap stall-bubble-speaker'));
    bubble.replaceChildren(...kids);
  }

  function renderTray(shown: boolean): void {
    tray.hidden = !shown;
    const size = state.tray.reduce((n, l) => n + l.qty, 0);
    trayCount.textContent = `${size}/${cfg.traySize}`;
    trayItems.replaceChildren(...(state.tray.length === 0
      ? [h('span', { class: 'stall-tray-empty' }, 'Tap the menu to fill the tray')]
      : state.tray.map(l => {
        const b = h('button', { class: 'stall-tray-item', 'data-tray': l.wordId, 'aria-label': `Take one ${word(l.wordId)?.english ?? ''} off the tray` },
          ...itemFace(l.wordId, 34), h('span', { class: 'stall-badge' }, `×${l.qty}`));
        b.disabled = state.phase !== 'order';
        b.addEventListener('click', () => act(() => ({ state: removeFromTray(state, l.wordId), events: [] })));
        return b;
      })));
  }

  function renderControls(): void {
    const o = state.order!;
    controls.dataset.phase = state.phase;
    if (state.phase === 'order') {
      controls.replaceChildren(h('div', { class: `stall-menu${cfg.menu.length > 8 ? ' is-long' : ''}` }, ...cfg.menu.map(w => {
        const b = h('button', { class: `stall-item${w.id === newWord ? ' is-new' : ''}`, 'data-menu': w.id, 'aria-label': w.english }, ...itemFace(w.id, 44));
        b.addEventListener('click', () => {
          const before = state.tray;
          act(() => ({ state: addToTray(state, w.id, cfg), events: [] }));
          if (state.tray !== before) sfx('pop', app.save);
        });
        return b;
      })));
      controls.querySelector('.is-new')?.scrollIntoView?.({ block: 'nearest' });
    } else if (state.phase === 'change') {
      if (choices?.order !== o) choices = { order: o, amounts: changeChoices(o, app.rng) };
      const pin = showsPinyin();
      controls.replaceChildren(
        h('div', { class: 'stall-paid', 'data-testid': 'paid' },
          svg(noteArt(o.paid!, 92), 'art-wrap stall-note'),
          h('span', { class: 'stall-paid-text' },
            h('span', {}, `They hand you ${o.paid} 块`),
            h('span', {}, `The bill is ${o.total} 块`),
            h('span', { class: 'stall-ask' }, h('span', { lang: 'zh-CN' }, '找钱'), ' · give change'))),
        h('div', { class: 'stall-choices' }, ...choices.amounts.map(n => {
          const b = h('button', { class: 'choice stall-choice', 'data-change': String(n), 'aria-label': `${n} kuai` },
            h('span', { class: 'hanzi', lang: 'zh-CN' }, quantity(n, '块')),
            ...(pin ? [h('span', { class: 'pinyin' }, String(n))] : []));
          b.addEventListener('click', () => act(() => giveChange(state, n, cfg, app.rng)));
          return b;
        })));
    } else if (state.phase === 'reply') {
      const pin = showsPinyin();
      controls.replaceChildren(
        h('p', { class: 'stall-ask' }, 'Reply'),
        h('div', { class: 'stall-choices stall-replies' }, ...(o.reply?.options ?? []).map(opt => {
          const b = h('button', { class: 'choice stall-choice', 'data-reply': opt },
            h('span', { class: 'hanzi', lang: 'zh-CN' }, opt),
            ...(pin && PINYIN_BY_HANZI.has(opt) ? [h('span', { class: 'pinyin' }, PINYIN_BY_HANZI.get(opt)!)] : []));
          b.addEventListener('click', () => act(() => reply(state, opt, cfg, app.rng)));
          return b;
        })));
    } else if (state.phase === 'wait') {
      const hour = state.clockHour ?? 12;
      const minus = h('button', { class: 'btn-icon stall-clock-btn', 'data-testid': 'clock-minus', 'aria-label': 'One hour earlier' }, '−');
      const plus = h('button', { class: 'btn-icon stall-clock-btn', 'data-testid': 'clock-plus', 'aria-label': 'One hour later' }, '+');
      minus.addEventListener('click', () => act(() => ({ state: setClock(state, hour === 1 ? 12 : hour - 1), events: [] })));
      plus.addEventListener('click', () => act(() => ({ state: setClock(state, hour === 12 ? 1 : hour + 1), events: [] })));
      controls.replaceChildren(
        h('p', { class: 'stall-ask' }, 'Set the clock to when they will come, then serve'),
        h('div', { class: 'stall-clock-row' }, minus,
          h('div', { class: 'stall-clock', 'data-testid': 'clock-hour', 'data-hour': String(hour) },
            svg(clockArt(hour, 112)),
            h('span', { class: 'hanzi stall-clock-label', lang: 'zh-CN' }, `${hour === 2 ? '两' : numToHanzi(hour)}点`)),
          plus));
    }
  }

  // ---------- state changes ----------
  function act(fn: () => { state: DayState; events: DayEvent[] }): void {
    if (paused || done || holdMs > 0) return;
    apply(fn());
  }

  function apply(r: { state: DayState; events: DayEvent[] }): void {
    const prev = state;
    state = r.state;
    for (const e of r.events) handle(e, prev);
    if (state.order && state.order !== shownOrder) arrive(prev);
    render();
  }

  function handle(e: DayEvent, prev: DayState): void {
    const now = app.now();
    if (e.type === 'served') {
      if (e.firstTry) app.update(s => recordable(s, e.wordIds).reduce((acc, id) => record(acc, id, true, now), s));
      app.update(s => ({ ...s, coins: s.coins + e.pay }));
      sfx('coin', app.save);
      react({ mood: 'happy', pay: e.pay });
    } else if (e.type === 'retry' || e.type === 'left') {
      // one miss per customer, recorded against what was wrong (food on the tray, change, or the clock)
      if (!penalised) {
        penalised = true;
        const ids = recordable(app.save, missedIds(prev));
        ids.forEach(id => missed.add(id));
        app.update(s => ids.reduce((acc, id) => record(acc, id, false, now), s));
      }
      sfx('wrong', app.save);
      if (e.type === 'left') react({ mood: 'gone' });
      else {
        shake();
        if (prev.order) say(prev.order.text, app.save);
      }
    } else if (e.type === 'dayOver') {
      endDay(e);
    }
  }

  function react(r: { mood: Mood; pay?: number }): void {
    reaction = r;
    holdMs = REACT_MS;
    newWord = null;
    if (r.pay !== undefined) {
      pop.hidden = false;
      pop.replaceChildren(svg(art('coin', 28)), `+${r.pay}`);
      pop.classList.remove('is-on'); void pop.offsetWidth; pop.classList.add('is-on');
    }
  }

  function shake(): void {
    scene.classList.remove('is-shake'); void scene.offsetWidth; scene.classList.add('is-shake');
  }

  function arrive(prev: DayState): void {
    shownOrder = state.order;
    customerNo++;
    reaction = null;
    pop.hidden = true;
    // an introduction: the queue shrank, and its head is what this customer orders
    const queueBefore = customerNo === 1 ? pendingIntro : prev.intro;
    newWord = queueBefore.length > state.intro.length ? queueBefore[0] ?? null : null;
    if (customerNo === 1) pendingIntro = [];
    penalised = false;
    // consumed only now, so quitting before an introduction keeps it queued
    if (newWord) { const id = newWord; app.update(s => consumeIntroduction(markTaught(s, id, app.now()), id)); }
    say(state.order!.text, app.save);
  }

  let endTimer = 0;
  let ended = false;
  /** Rush hour best counts even when the player quits part way. */
  function keepRushBest(): void {
    if (!rush || ended || state.served <= app.save.stall.rushBest) return;
    const served = state.served;
    app.update(s => ({ ...s, stall: { ...s.stall, rushBest: Math.max(s.stall.rushBest, served) } }));
  }
  function endDay(e: Extract<DayEvent, { type: 'dayOver' }>): void {
    ended = true;
    if (rush) {
      const best = app.save.stall.rushBest;
      app.update(s => ({ ...s, stall: { ...s.stall, rushBest: Math.max(s.stall.rushBest, e.served) } }));
      sfx(e.served > best ? 'win' : 'lose', app.save);
      endTimer = window.setTimeout(() => finish(e.served > best ? 'New best!' : 'Rush hour over',
        [`Served ${e.served}`, `Best ${Math.max(best, e.served)}`, `Earned ${e.earned} 块`], 'Rush again', again), REACT_MS);
    } else {
      app.update(s => ({ ...s, stall: { ...s.stall, day: s.stall.day + 1 } }));
      sfx(e.lost >= LIVES ? 'lose' : 'win', app.save);
      endTimer = window.setTimeout(() => finish(e.lost >= LIVES ? `Day ${day} closed early` : `Day ${day} done`,
        [`Served ${e.served}`, `Earned ${e.earned} 块`], 'To the shop', () => showShop(root, app, () => app.go('menu'))), REACT_MS);
    }
  }

  function finish(title: string, lines: string[], againLabel: string, onAgain: () => void): void {
    stop();
    showSummary(root, {
      title, lines, againLabel, onAgain,
      missed: [...missed].map(word).filter((w): w is Word => !!w),
      onMenu: () => app.go('menu'),
      onHear: w => say(w.hanzi, app.save),
    });
  }

  // ---------- loop ----------
  function frame(ts: number): void {
    if (paused || done) return;
    const dt = last === null ? 0 : Math.min(100, ts - last);
    last = ts;
    if (holdMs > 0) {
      holdMs -= dt;
      if (holdMs <= 0 && state.phase !== 'over') { holdMs = 0; reaction = state.order ? null : reaction; }
    } else if (state.phase !== 'over') {
      apply(tickDay(state, dt, cfg, app.rng));
    }
    render();
    raf = requestAnimationFrame(frame);
  }

  function pause(): void {
    if (paused || done || state.phase === 'over') return;
    paused = true;
    cancelAnimationFrame(raf);
    const go = h('button', { class: 'btn btn-primary', 'data-testid': 'resume' }, svg(art('play', 26)), 'Tap to continue');
    const menu = h('button', { class: 'btn btn-paper', 'data-testid': 'paused-menu' }, 'Menu');
    menu.addEventListener('click', e => { e.stopPropagation(); app.go('menu'); });
    overlay = h('div', { class: 'overlay stall-paused', 'data-testid': 'paused', role: 'dialog', 'aria-label': 'Paused' },
      h('div', { class: 'dialog stall-paused-card' },
        h('h2', { class: 'dialog-title' }, 'Paused'),
        h('p', { class: 'dialog-text' }, 'Your customers will wait for you.'),
        h('div', { class: 'stall-paused-actions' }, go, menu)));
    overlay.addEventListener('click', resume);
    screen.append(overlay);
  }

  function resume(): void {
    if (!paused || done) return;
    paused = false;
    overlay?.remove();
    overlay = null;
    last = null;
    raf = requestAnimationFrame(frame);
  }

  function stop(): void {
    done = true;
    cancelAnimationFrame(raf);
  }

  bubble.addEventListener('click', () => { if (state.order) say(state.order.text, app.save); });
  serveBtn.addEventListener('click', () => {
    const before = state.phase;
    act(() => serve(state, cfg, app.rng));
    if (before === 'order' && (state.phase === 'change' || state.phase === 'wait')) sfx('right', app.save);
  });
  pauseBtn.addEventListener('click', pause);

  arrive(state);
  render();
  raf = requestAnimationFrame(frame);

  return {
    state: () => state,
    force: kind => { cfg.forceKind = kind; },
    pause,
    stop() { keepRushBest(); stop(); window.clearTimeout(endTimer); },
  };
}
