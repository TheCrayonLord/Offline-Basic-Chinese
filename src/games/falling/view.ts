import { art, PALETTE } from '../../art/ui';
import { listening, say, sfx } from '../../core/audio';
import { checkRefunder, distractors, pickWords, type Session } from '../../core/picker';
import { markTaught, record } from '../../core/progress';
import type { Word } from '../../core/types';
import { WORD_BY_ID, WORDS } from '../../core/words';
import { h, svg, topBar } from '../../ui/dom';
import type { App, Screen } from '../../ui/router';
import { showSummary } from '../../ui/summary';
import { LIVES, REVEAL_MS, startRun, tap, tick, type Drop, type FallDeps, type FallEvent, type FallState, type Prompt } from './logic';

const { paper, ink, red, mustard, dusk, mustardTint, jadeTint, redTint } = PALETTE;
const INK_SOFT = '#6b5848';

/** Tile colourways, picked per drop id, after the paper tiles in the menu card art. */
const TILE_COLOURS = [
  { fill: paper, text: ink },
  { fill: mustardTint, text: ink },
  { fill: paper, text: red },
] as const;

const POP_MS = 380;
const SHAKE_MS = 420;
const LAND_GAP = 30;          // px from the stage bottom to the landing line
const MIN_HIT = 48;           // smallest hit box side, CSS px
const HIT_PAD = 10;          // extra slop around every tile
const HAN = /\p{Script=Han}/u;

/** First pinyin for each hanzi, to show under distractor tiles. */
const PINYIN_BY_HANZI = new Map<string, string>();
for (const w of WORDS) if (!PINYIN_BY_HANZI.has(w.hanzi)) PINYIN_BY_HANZI.set(w.hanzi, w.pinyin);

interface Geo { cx: number; cy: number; w: number; h: number; rot: number; fs: number; lines: string[]; pinyin?: string }
interface Pop { geo: Geo; drop: Drop; t0: number }

interface FallingHook { state(): FallState; tapCorrect(): void; tapWrong(): void; correctPoint(): { x: number; y: number } | null }
declare global { interface Window { __falling?: FallingHook } }

const testMode = () => new URLSearchParams(location.search).get('test') === '1';

export const fallingScreen: Screen = (root, app) => {
  let current: Run | null = null;
  const onVisibility = () => { if (document.visibilityState === 'hidden') current?.pause(); };
  document.addEventListener('visibilitychange', onVisibility);

  const play = () => { current?.stop(); current = startGame(root, app, play); };
  play();

  if (testMode()) {
    window.__falling = {
      state: () => current!.state(),
      tapCorrect: () => current?.tapWhere(d => d.correct),
      tapWrong: () => current?.tapWrong(),
      correctPoint: () => current?.pointOf(d => d.correct) ?? null,
    };
  }

  return () => {
    current?.stop();
    current = null;
    document.removeEventListener('visibilitychange', onVisibility);
    if (testMode()) delete window.__falling;
  };
};

interface Run {
  state(): FallState;
  pause(): void;
  stop(): void;
  tapWhere(pred: (d: Drop) => boolean): void;
  /** Test hook: answer the next answerable prompt wrongly; a teach tile has no wrong answer, so it is caught first. */
  tapWrong(): void;
  pointOf(pred: (d: Drop) => boolean): { x: number; y: number } | null;
}

function startGame(root: HTMLElement, app: App, again: () => void): Run {
  const session: Session = { newCount: 0 };
  const refund = checkRefunder(session);
  const deps: FallDeps = {
    next: () => refund.picked(pickWords(app.save, session, 1, app.now(), app.rng))[0] ?? null,
    distract: (w, n) => distractors(w, n, app.save, app.rng),
    rng: app.rng,
    listening: listening(app.save),
  };
  let state = tick(startRun(deps), 0, deps).state;   // spawns the first prompt at once
  const noop: Run = { state: () => state, pause() {}, stop() {}, tapWhere() {}, tapWrong() {}, pointOf: () => null };
  if (!state.prompt) { showNoWords(root, app); return noop; }

  // ---------- DOM ----------
  const pauseBtn = h('button', { class: 'btn-icon btn-icon-paper', 'data-testid': 'pause', 'aria-label': 'Pause' }, svg(art('pause', 28)));
  const lives = h('div', { class: 'fall-lives', 'data-testid': 'lives', 'aria-label': 'Lives' });
  const score = h('span', { 'data-testid': 'score' }, '0');
  const combo = h('span', { class: 'fall-combo', hidden: true });
  const promptBox = h('section', { class: 'panel fall-prompt', 'aria-live': 'polite' });
  const canvas = h('canvas', { class: 'fall-canvas', 'data-testid': 'falling-canvas' });
  const reveal = h('div', { class: 'fall-reveal', hidden: true });
  const stage = h('div', { class: 'fall-stage' }, canvas, reveal);

  root.replaceChildren(h('main', { class: 'screen screen-falling', 'data-testid': 'falling-screen' },
    topBar('Falling Characters', () => app.go('menu'), pauseBtn),
    h('div', { class: 'fall-hud' }, lives, h('div', { class: 'chip fall-score', 'aria-label': 'Score' }, svg(art('star', 26)), score, combo)),
    promptBox,
    stage));

  const ctx = canvas.getContext('2d');
  const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
  const pinyinMode = app.save.settings.pinyin;

  let raf = 0;
  let last: number | null = null;
  let paused = false;
  let done = false;
  let overMs = 0;
  let W = 0, H = 0, dpr = 1;
  let backdrop: HTMLCanvasElement | null = null;
  let pops: Pop[] = [];
  let shake: { id: number; t0: number } | null = null;
  let shownLives = -1, shownScore = -1, shownCombo = -1, shownReveal: Word | null = null;
  let overlay: HTMLElement | null = null;

  // ---------- prompt bar ----------
  const speakBtn = (word: Word, label: string) => {
    const b = h('button', { class: 'btn btn-jade fall-hear', 'data-testid': 'hear', 'aria-label': 'Hear the word' }, svg(art('speaker', 30)), label);
    b.addEventListener('click', () => say(word.hanzi, app.save));
    return b;
  };
  function showPrompt(p: Prompt): void {
    const w = p.word;
    const kids: Node[] = [];
    if (p.kind === 'teach') {
      kids.push(h('p', { class: 'fall-ask' }, h('span', { class: 'tag-new' }, 'New'), ' Catch it to learn it'),
        h('div', { class: 'fall-teach' },
          h('span', { class: 'hanzi fall-teach-hanzi', lang: 'zh-CN' }, w.hanzi),
          h('span', { class: 'fall-teach-text' },
            ...(pinyinMode === 'never' ? [] : [h('span', { class: 'pinyin' }, w.pinyin)]),
            h('span', { class: 'fall-en' }, w.english))));
      if (deps.listening) kids.push(speakBtn(w, 'Hear'));
    } else if (p.kind === 'tone') {
      kids.push(h('p', { class: 'fall-ask' }, 'Which tone do you hear?'),
        h('div', { class: 'fall-row' }, h('span', { class: 'hanzi fall-prompt-hanzi', lang: 'zh-CN' }, w.hanzi), speakBtn(w, 'Again')));
    } else if (p.via === 'audio') {
      kids.push(h('p', { class: 'fall-ask' }, 'Tap the word you hear'), h('div', { class: 'fall-row' }, speakBtn(w, 'Hear again')));
    } else {
      kids.push(h('p', { class: 'fall-ask' }, 'Tap the word for'), h('p', { class: 'fall-en fall-en-big' }, w.english));
    }
    promptBox.dataset.kind = p.kind === 'meaning' ? `meaning-${p.via}` : p.kind;
    promptBox.replaceChildren(...kids);
    if (p.kind !== 'meaning' || p.via === 'audio') say(w.hanzi, app.save);
  }

  // ---------- HUD and reveal ----------
  function renderDom(): void {
    if (state.lives !== shownLives) {
      const lost = shownLives > state.lives;
      shownLives = state.lives;
      lives.dataset.lives = String(state.lives);
      lives.replaceChildren(...Array.from({ length: LIVES }, (_, i) =>
        svg(art(i < state.lives ? 'heart' : 'heartEmpty', 34), i === state.lives && lost ? 'art-wrap fall-heart-lost' : 'art-wrap')));
    }
    if (state.score !== shownScore) { shownScore = state.score; score.textContent = String(state.score); }
    if (state.combo !== shownCombo) {
      shownCombo = state.combo;
      combo.hidden = state.combo < 2;
      combo.textContent = `×${state.combo}`;
    }
    const rw = state.reveal?.word ?? null;
    if (rw !== shownReveal) {
      shownReveal = rw;
      reveal.hidden = !rw;
      if (rw) {
        // keep the answer card clear of the tiles so the highlighted right tile stays visible
        const shown = state.drops.filter(d => d.y >= 0);
        const mean = shown.length ? shown.reduce((a, d) => a + d.y, 0) / shown.length : 1;
        reveal.dataset.at = mean < 0.5 ? 'low' : 'high';
        reveal.replaceChildren(h('div', { class: 'fall-reveal-card', 'data-testid': 'reveal' },
          h('span', { class: 'fall-reveal-label' }, 'It was'),
          h('span', { class: 'hanzi fall-reveal-hanzi', lang: 'zh-CN' }, rw.hanzi),
          ...(pinyinMode === 'never' ? [] : [h('span', { class: 'pinyin fall-reveal-pinyin' }, rw.pinyin)]),
          h('span', { class: 'fall-en' }, rw.english)));
      }
    }
  }

  // ---------- state changes ----------
  function apply(r: { state: FallState; events: FallEvent[] }): void {
    const before = state.prompt;
    state = r.state;
    for (const e of r.events) {
      if (e.type === 'right') { refund.answered(e.wordId, true); app.update(s => record(s, e.wordId, true, app.now())); sfx('right', app.save); }
      else if (e.type === 'wrong' || e.type === 'landed') { refund.answered(e.wordId, false); app.update(s => record(s, e.wordId, false, app.now())); sfx('wrong', app.save); }
      else if (e.type === 'taught') { app.update(s => markTaught(s, e.wordId, app.now())); sfx('pop', app.save); }
      else if (e.type === 'over') sfx('lose', app.save);
    }
    if (state.prompt && state.prompt !== before) showPrompt(state.prompt);
    renderDom();
  }

  function tapDrop(drop: Drop, now: number): void {
    if (paused || done) return;
    const geo = geometry(drop);
    const r = tap(state, drop.id, deps);
    if (r.events.some(e => e.type === 'right' || e.type === 'taught')) pops.push({ geo, drop, t0: now });
    if (r.events.some(e => e.type === 'wrong')) shake = { id: drop.id, t0: now };
    apply(r);
    draw(now);
  }

  /** The test hook can call in before the next frame has spawned a prompt. */
  function ensurePrompt(): void {
    if (!state.prompt && !state.reveal && !state.over) apply(tick(state, 0, deps));
  }

  // ---------- geometry ----------
  const fontFor = (size: number) => `700 ${size}px ${font}`;
  const PAD_X = 20;          // total horizontal padding inside a tile
  const GAP = 4;             // space between lanes and at the stage edges

  interface Size { w: number; h: number; fs: number; lines: string[]; pinyin?: string }
  const sizeCache = new Map<string, Size>();
  /** Tile size: hanzi from 46 px down to 40 px to fit a lane, never smaller; four or more hanzi wrap onto two lines. */
  function sizeOf(d: Drop): Size {
    const pinyin = pinyinFor(d);
    const key = `${d.label}|${pinyin ?? ''}|${d.sub ?? ''}|${W}`;
    const hit = sizeCache.get(key);
    if (hit) return hit;
    const chars = Array.from(d.label);
    const han = HAN.test(d.label);
    const lines = han && chars.length >= 4
      ? [chars.slice(0, Math.ceil(chars.length / 2)).join(''), chars.slice(Math.ceil(chars.length / 2)).join('')]
      : [d.label];
    const fit = W / 3 - GAP - PAD_X;
    const minFs = han ? 40 : 30;
    let fs = 46, tw = 0;
    for (; ; fs -= 2) {
      ctx!.font = fontFor(fs);
      tw = Math.max(...lines.map(l => ctx!.measureText(l).width));
      if (tw <= fit || fs <= minFs) break;
    }
    if (d.sub) { ctx!.font = `700 15px ${font}`; tw = Math.max(tw, ctx!.measureText(d.sub).width); }
    const w = Math.min(W - 2 * GAP, Math.max(78, tw + PAD_X));
    const h = Math.round(fs * 1.15 * lines.length) + 22 + (pinyin ? 20 : 0) + (d.sub ? 22 : 0);
    const out = { w, h, fs, lines, pinyin };
    sizeCache.set(key, out);
    return out;
  }

  function pinyinFor(d: Drop): string | undefined {
    if (pinyinMode !== 'always' || !state.prompt || state.prompt.kind !== 'meaning') return undefined;
    return d.correct ? state.prompt.word.pinyin : PINYIN_BY_HANZI.get(d.label);
  }

  /** Lane centres for the current prompt: equal thirds, widened for a lane whose tile needs more room. */
  let laneKey = '';
  let lanes: number[] = [];
  function laneCentres(): number[] {
    const key = `${W}|${state.drops.map(d => d.id).join(',')}`;
    if (key === laneKey) return lanes;
    const need = [0, 0, 0];
    for (const d of state.drops) need[d.lane] = Math.max(need[d.lane], sizeOf(d).w + GAP);
    const free = Math.max(0, W - GAP - need.reduce((a, b) => a + b, 0));
    const widths = need.every(n => n <= W / 3) ? [W / 3, W / 3, W / 3] : need.map(n => n + free / 3);
    let x = need.every(n => n <= W / 3) ? 0 : GAP / 2;
    lanes = widths.map(wl => { const c = x + wl / 2; x += wl; return c; });
    laneKey = key;
    return lanes;
  }

  function geometry(d: Drop): Geo {
    const { w, h, fs, lines, pinyin } = sizeOf(d);
    const cx = Math.min(W - w / 2 - GAP, Math.max(w / 2 + GAP, laneCentres()[d.lane]));
    const top = h / 2 + 8;
    const landY = H - LAND_GAP;
    const cy = top + d.y * (landY - top);
    const rot = (((d.id * 37) % 9) - 4) * 0.022;   // about ±5°
    return { cx, cy, w, h, rot, fs, lines, pinyin };
  }

  /** The visible drop under a point, with generous hit boxes; the lowest wins where tiles overlap. */
  function dropAt(x: number, y: number): Drop | null {
    let best: Drop | null = null;
    for (const d of state.drops) {
      if (d.y < 0) continue;
      const g = geometry(d);
      const hw = Math.max(g.w, MIN_HIT) / 2 + HIT_PAD;
      const hh = Math.max(g.h, MIN_HIT) / 2 + HIT_PAD;
      if (Math.abs(x - g.cx) <= hw && Math.abs(y - g.cy) <= hh && (!best || d.y > best.y)) best = d;
    }
    return best;
  }

  // ---------- drawing ----------
  function resize(): boolean {
    const w = stage.clientWidth, h2 = stage.clientHeight, r = window.devicePixelRatio || 1;
    if (!w || !h2) return false;
    if (w === W && h2 === H && r === dpr) return true;
    W = w; H = h2; dpr = r;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    backdrop = null;
    sizeCache.clear();
    laneKey = '';
    return true;
  }

  function paintBackdrop(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = canvas.width; c.height = canvas.height;
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#2a4066');
    sky.addColorStop(1, dusk);
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
    // stars and sparkles at fixed, hand-placed fractions
    g.fillStyle = mustardTint;
    const dots = [[.08, .07], [.27, .16], [.55, .05], [.78, .12], [.93, .28], [.15, .38], [.62, .3], [.86, .55], [.05, .66], [.42, .58], [.7, .74]];
    for (const [fx, fy] of dots) { g.beginPath(); g.arc(fx * W, fy * H, 1.6, 0, Math.PI * 2); g.fill(); }
    for (const [fx, fy, s] of [[.2, .26, 6], [.86, .4, 5], [.48, .44, 4]]) sparkle(g, fx * W, fy * H, s);
    // soft rain streaks
    g.strokeStyle = 'rgba(143, 163, 196, .35)';
    g.lineWidth = 2.4; g.lineCap = 'round';
    for (const [fx, fy, len] of [[.12, .18, 26], [.36, .32, 18], [.58, .14, 22], [.74, .42, 26], [.9, .1, 16], [.3, .66, 20], [.66, .6, 18]]) {
      g.beginPath(); g.moveTo(fx * W, fy * H); g.lineTo(fx * W, fy * H + len); g.stroke();
    }
    // wavy ground band below the landing line
    const landY = H - LAND_GAP;
    g.fillStyle = 'rgba(143, 163, 196, .45)';
    g.beginPath();
    g.moveTo(0, landY - 6);
    for (let x = 0; x <= W; x += W / 6) g.quadraticCurveTo(x + W / 12, landY - 14 + (x / W) * 6, x + W / 6, landY - 6);
    g.lineTo(W, H); g.lineTo(0, H); g.closePath(); g.fill();
    // red dashed landing line
    g.strokeStyle = red; g.lineWidth = 4; g.lineCap = 'round';
    g.setLineDash([12, 10]);
    g.beginPath(); g.moveTo(10, landY); g.lineTo(W - 10, landY); g.stroke();
    g.setLineDash([]);
    return c;
  }

  function sparkle(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
    g.beginPath();
    g.moveTo(x, y - s); g.quadraticCurveTo(x, y, x + s, y); g.quadraticCurveTo(x, y, x, y + s);
    g.quadraticCurveTo(x, y, x - s, y); g.quadraticCurveTo(x, y, x, y - s);
    g.fill();
  }

  /** A slightly wobbly hand-cut rounded tile, centred on 0,0. */
  function tilePath(g: CanvasRenderingContext2D, w: number, h: number, seed: number): void {
    const j = (k: number) => (((seed * 13 + k * 7) % 5) - 2) * 0.6;
    const pts = [[-w / 2 + j(1), -h / 2 + j(2)], [w / 2 + j(3), -h / 2 + j(4)], [w / 2 + j(5), h / 2 + j(6)], [-w / 2 + j(7), h / 2 + j(8)]];
    const r = 12;
    g.beginPath();
    g.moveTo((pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2);
    for (let i = 1; i <= 4; i++) {
      const p = pts[i % 4], n = pts[(i + 1) % 4];
      g.arcTo(p[0], p[1], (p[0] + n[0]) / 2, (p[1] + n[1]) / 2, r);
    }
    g.closePath();
  }

  function drawTile(g: CanvasRenderingContext2D, d: Drop, geo: Geo, opts: { fill?: string; text?: string; alpha?: number; scale?: number; dx?: number } = {}): void {
    const colours = TILE_COLOURS[d.id % TILE_COLOURS.length];
    g.save();
    g.globalAlpha = opts.alpha ?? 1;
    g.translate(geo.cx + (opts.dx ?? 0), geo.cy);
    g.rotate(geo.rot);
    if (opts.scale) g.scale(opts.scale, opts.scale);
    tilePath(g, geo.w, geo.h, d.id);
    g.shadowColor = 'rgba(20, 16, 12, .45)';
    g.shadowBlur = 10;
    g.shadowOffsetY = 5;
    g.fillStyle = opts.fill ?? (d.sub ? jadeTint : colours.fill);
    g.fill();
    g.shadowColor = 'transparent';
    g.lineWidth = 3.5; g.lineJoin = 'round'; g.strokeStyle = ink;
    g.stroke();
    // paper fold highlight along the top edge
    g.strokeStyle = 'rgba(255, 255, 255, .55)';
    g.lineWidth = 2.5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-geo.w / 2 + 12, -geo.h / 2 + 6); g.lineTo(-geo.w / 2 + Math.min(34, geo.w / 3), -geo.h / 2 + 6); g.stroke();

    const lineH = geo.fs * 1.15;
    const extra = (geo.pinyin ? 20 : 0) + (d.sub ? 22 : 0);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = opts.text ?? colours.text;
    g.font = fontFor(geo.fs);
    let y = -extra / 2 - (lineH * (geo.lines.length - 1)) / 2 + 1;
    for (const l of geo.lines) { g.fillText(l, 0, y); y += lineH; }
    y += -lineH + geo.fs * 0.6 + 4;
    if (geo.pinyin) { g.font = `600 15px ${font}`; g.fillStyle = INK_SOFT; g.fillText(geo.pinyin, 0, y + 6); y += 20; }
    if (d.sub) { g.font = `700 15px ${font}`; g.fillStyle = ink; g.fillText(d.sub, 0, y + 8, geo.w - 12); }
    g.restore();
  }

  function draw(now: number): void {
    if (!ctx || !resize()) return;
    backdrop ??= paintBackdrop();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(backdrop, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    for (const d of state.drops) {
      if (d.y < 0) continue;
      const geo = geometry(d);
      if (state.reveal) {
        const isShaking = shake?.id === d.id;
        const t = shake ? (now - shake.t0) / SHAKE_MS : 1;
        const dx = isShaking && t < 1 ? Math.sin(t * Math.PI * 8) * 9 * (1 - t) : 0;
        if (d.correct) drawTile(ctx, d, geo, { fill: jadeTint, text: ink });
        else if (isShaking) drawTile(ctx, d, geo, { fill: redTint, text: ink, dx });
        else drawTile(ctx, d, geo, { alpha: 0.6 });
      } else {
        drawTile(ctx, d, geo);
      }
    }

    pops = pops.filter(p => now - p.t0 < POP_MS);
    for (const p of pops) {
      const t = (now - p.t0) / POP_MS;
      const ease = 1 - (1 - t) * (1 - t);
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = mustard; ctx.lineWidth = 5 * (1 - t) + 1;
      ctx.beginPath(); ctx.arc(p.geo.cx, p.geo.cy, Math.max(p.geo.w, p.geo.h) * (0.5 + ease * 0.6), 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      drawTile(ctx, p.drop, p.geo, { fill: jadeTint, text: ink, alpha: 1 - t, scale: 1 + ease * 0.45 });
    }
  }

  // ---------- loop ----------
  function frame(ts: number): void {
    if (paused || done) return;
    const dt = last === null ? 0 : ts - last;
    last = ts;
    if (state.over) {
      overMs += Math.min(dt, 100);
      if (overMs >= REVEAL_MS) { finish(); return; }
    } else {
      apply(tick(state, dt, deps));
    }
    draw(ts);
    raf = requestAnimationFrame(frame);
  }

  function finish(): void {
    done = true;
    cancelAnimationFrame(raf);
    const prevBest = app.save.fallingBest;
    const best = Math.max(prevBest, state.score);
    app.update(s => ({ ...s, fallingBest: Math.max(s.fallingBest, state.score) }));
    const missed = state.missed.map(id => WORD_BY_ID[id]).filter((w): w is Word => !!w);
    showSummary(root, {
      title: state.score > prevBest ? 'New best!' : 'Game over',
      lines: [`Score ${state.score}`, `Best ${best}`],
      missed,
      onAgain: again,
      onMenu: () => app.go('menu'),
      onHear: w => say(w.hanzi, app.save),
    });
  }

  function pause(): void {
    if (paused || done) return;
    paused = true;
    cancelAnimationFrame(raf);
    const go = h('button', { class: 'btn btn-primary', 'data-testid': 'resume' }, svg(art('play', 26)), 'Tap to continue');
    const menu = h('button', { class: 'btn btn-paper', 'data-testid': 'paused-menu' }, 'Menu');
    menu.addEventListener('click', e => { e.stopPropagation(); app.go('menu'); });
    overlay = h('div', { class: 'overlay fall-paused', 'data-testid': 'paused', role: 'dialog', 'aria-label': 'Paused' },
      h('div', { class: 'dialog fall-paused-card' },
        h('h2', { class: 'dialog-title' }, 'Paused'),
        h('p', { class: 'dialog-text' }, 'The characters will wait for you.'),
        h('div', { class: 'fall-paused-actions' }, go, menu)));
    overlay.addEventListener('click', resume);
    root.querySelector('.screen-falling')?.append(overlay);
  }

  function resume(): void {
    if (!paused || done) return;
    paused = false;
    overlay?.remove();
    overlay = null;
    last = null;
    raf = requestAnimationFrame(frame);
  }

  canvas.addEventListener('pointerdown', e => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const d = dropAt(e.clientX - rect.left, e.clientY - rect.top);
    if (d) tapDrop(d, performance.now());
  });
  pauseBtn.addEventListener('click', pause);

  showPrompt(state.prompt);
  renderDom();
  raf = requestAnimationFrame(frame);

  const visible = (pred: (d: Drop) => boolean) => { ensurePrompt(); return state.drops.find(d => d.y >= 0 && pred(d)); };
  return {
    state: () => state,
    pause,
    stop() { done = true; cancelAnimationFrame(raf); },
    tapWhere(pred) { const d = visible(pred); if (d) tapDrop(d, performance.now()); },
    tapWrong() {
      for (let i = 0; i < 8; i++) {
        ensurePrompt();
        if (state.prompt?.kind !== 'teach') break;
        tapDrop(state.drops[0], performance.now());
      }
      const d = state.drops.find(x => x.y >= 0 && !x.correct);
      if (d) tapDrop(d, performance.now());
    },
    pointOf(pred) {
      const d = visible(pred);
      if (!d || !resize()) return null;
      const g = geometry(d);
      return { x: g.cx, y: g.cy };
    },
  };
}

function showNoWords(root: HTMLElement, app: App): void {
  const back = h('button', { class: 'btn btn-primary', 'data-testid': 'no-words-back' }, 'Back to menu');
  back.addEventListener('click', () => app.go('menu'));
  root.replaceChildren(h('main', { class: 'screen screen-falling-empty', 'data-testid': 'falling-screen' },
    topBar('Falling Characters', () => app.go('menu')),
    h('section', { class: 'panel' },
      h('h2', { class: 'dialog-title' }, 'No words to practise yet'),
      h('p', { class: 'dialog-text' }, 'No words to practise right now.'),
      back)));
}
