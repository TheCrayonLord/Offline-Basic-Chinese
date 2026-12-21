// One layout per Journey encounter. Each render function returns the `encounter` element;
// taps go back to the stage controller through `View`. Feedback marking and timers live in view.ts.

import { bridgeArt, CARD_COLOURS, gateArt, plankArt, sceneArt, signBoardArt, signpostArt, skyLightSide, travellerArt, villagerArt } from '../../art/journey';
import { foodArt } from '../../art/food';
import { art } from '../../art/ui';
import type { Word } from '../../core/types';
import { h, svg } from '../../ui/dom';
import type { Encounter } from './encounters';

export interface View {
  scene: string;
  listening: boolean;
  /** Whether a prompt shows this word's pinyin (settings, and earlier mistakes in 'mistake' mode). */
  pinyin(w: Word): boolean;
  /** Whether answer choices show pinyin before answering: only with settings.pinyin 'always', so a hint never singles one out. */
  choicePinyin: boolean;
  say(w: Word): void;
  choose(choice: string | number): void;
  ok(): void;
}

type Of<T extends Encounter['type']> = Extract<Encounter, { type: T }>;

const PLANK_COLOURS = ['#f3d48a', '#f4e6cf', '#e9a08a', '#a9d1c3'];

function shell(type: string, ...kids: Node[]): HTMLElement {
  return h('section', { class: `encounter jr-${type}`, 'data-testid': 'encounter', 'data-type': type, 'data-ready': 'false' }, ...kids);
}

function scene(v: View, cls = '', ...kids: Node[]): HTMLElement {
  return h('div', { class: `jr-scene ${cls}`.trim() }, svg(sceneArt(v.scene), 'art-wrap jr-backdrop'), ...kids);
}

const hanziText = (w: Word, cls = '') => h('span', { class: `hanzi ${cls}`.trim(), lang: 'zh-CN' }, w.hanzi);
const pinyinText = (w: Word) => h('span', { class: 'pinyin' }, w.pinyin);

function hearButton(v: View, w: Word, label = 'Hear it'): HTMLElement {
  const b = h('button', { class: 'btn btn-jade jr-hear', 'data-testid': 'hear', 'aria-label': label }, svg(art('speaker', 30)), label);
  b.addEventListener('click', () => v.say(w));
  return b;
}

/** A round speaker button that fits in a speech bubble. */
function listenButton(v: View, w: Word): HTMLElement {
  const b = h('button', { class: 'btn-icon btn-jade jr-listen', 'data-testid': 'hear', 'aria-label': 'Hear them again' }, svg(art('speaker', 36)));
  b.addEventListener('click', () => v.say(w));
  return b;
}

function tap(el: HTMLElement, v: View, choice: string | number): HTMLElement {
  el.addEventListener('click', () => v.choose(choice));
  return el;
}

/** Hash of an id, to pick a stable colour or villager per word. */
const seedOf = (s: string) => Array.from(s).reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

/** A meaning card: the food drawing when the word has one, and the English. */
function meaningCard(w: Word, v: View, cls: string): HTMLElement {
  const colour = CARD_COLOURS[seedOf(w.id) % CARD_COLOURS.length];
  return tap(h('button', { class: `choice jr-card ${cls}`, 'data-choice': w.id, style: `--card:${colour}` },
    ...(w.stall ? [svg(foodArt(w.stall.icon, 48), 'art-wrap jr-card-art')] : []),
    h('span', { class: 'jr-card-en' }, w.english)), v, w.id);
}

/** A hanzi choice button (gate signpost rounds). */
function hanziChoice(w: Word, v: View): HTMLElement {
  return tap(h('button', { class: 'choice jr-hanzi-choice', 'data-choice': w.id },
    hanziText(w), ...(v.choicePinyin ? [pinyinText(w)] : [])), v, w.id);
}

function bubble(...kids: Node[]): HTMLElement {
  return h('div', { class: 'jr-bubble' }, ...kids);
}

function goalCard(label: string, w: Word): HTMLElement {
  return h('div', { class: 'panel jr-goal' },
    h('span', { class: 'jr-ask' }, label),
    h('span', { class: 'jr-goal-row' },
      ...(w.stall ? [svg(foodArt(w.stall.icon, 40), 'art-wrap')] : []),
      h('span', { class: 'jr-goal-en' }, w.english)));
}

// ---------- signpost ----------

export function signpostView(enc: Of<'signpost'>, v: View): HTMLElement {
  // the top board points away from the sun or moon, so it never covers it
  const first = skyLightSide(v.scene) === 'right' ? 'left' : 'right';
  const boards = enc.signs.map((w, i) => {
    const dir = i % 2 === 0 ? first : first === 'right' ? 'left' : 'right';
    return tap(h('button', { class: `jr-sign jr-sign-${dir}`, 'data-choice': w.id, 'aria-label': w.hanzi },
      svg(signBoardArt(dir, ['#fff8ee', '#f8e6b8', '#d3e8df'][i % 3]), 'art-wrap jr-sign-board'),
      h('span', { class: 'jr-sign-text' }, hanziText(w), ...(v.choicePinyin ? [pinyinText(w)] : []))), v, w.id);
  });
  return shell('signpost',
    goalCard('Find the sign that says', enc.goal),
    scene(v, 'jr-scene-tall',
      svg(signpostArt(250), 'art-wrap jr-post'),
      h('div', { class: 'jr-signs' }, ...boards)));
}

// ---------- eavesdrop ----------

export function eavesdropView(enc: Of<'eavesdrop'>, v: View): HTMLElement {
  const w = enc.word;
  const said = enc.silent
    ? bubble(hanziText(w, 'jr-bubble-hanzi'), ...(v.pinyin(w) ? [pinyinText(w)] : []))
    : bubble(listenButton(v, w));
  if (!enc.silent) said.classList.add('jr-bubble-listen');
  const seed = seedOf(w.id);
  return shell('eavesdrop',
    scene(v, '',
      h('div', { class: 'jr-figures' },
        svg(villagerArt(seed % 97 + 3, 104), 'art-wrap jr-figure'),
        said,
        svg(villagerArt(seed % 89 + 11, 96), 'art-wrap jr-figure jr-figure-flip'))),
    h('p', { class: 'jr-ask' }, enc.silent ? 'You overhear them. What does it mean?' : 'You overhear them. What did they say?'),
    h('div', { class: 'jr-cards' }, ...enc.options.map(o => meaningCard(o, v, 'jr-card-wide'))));
}

// ---------- tone bridge ----------

export function toneBridgeView(enc: Of<'toneBridge'>, step: number, v: View): HTMLElement {
  const s = enc.steps[step];
  return shell('toneBridge',
    h('div', { class: 'jr-scene jr-bridge' },
      svg(bridgeArt(v.scene, step, enc.steps.length), 'art-wrap jr-backdrop'),
      h('div', { class: 'jr-bridge-card' },
        hanziText(s.word, 'jr-bridge-hanzi'),
        hearButton(v, s.word, 'Again'))),
    h('p', { class: 'jr-ask' }, `Which tone do you hear? Plank ${step + 1} of ${enc.steps.length}`),
    h('div', { class: 'jr-planks' }, ...s.planks.map((p, i) =>
      tap(h('button', { class: 'jr-plank', 'data-choice': String(i) },
        svg(plankArt(PLANK_COLOURS[i % PLANK_COLOURS.length], i), 'art-wrap jr-plank-board'),
        h('span', { class: 'jr-plank-text' }, p)), v, i))));
}

// ---------- swap ----------

/** What the traveller (or guard) says for a swap: "I want …" for a thing, otherwise "What does “…” mean?". */
function swapLine(enc: Of<'swap'>, v: View, cls: string): Node[] {
  const w = enc.want;
  const want = enc.ask === 'want';
  return [want
    ? h('span', { class: `hanzi ${cls}`, lang: 'zh-CN' }, `我要${w.hanzi}`)
    : h('span', { class: `hanzi ${cls} is-ask`, lang: 'zh-CN' },
      h('span', { class: 'jr-line' }, `“${w.hanzi}”`), h('span', { class: 'jr-line' }, '是什么意思？')),
    ...(v.pinyin(w) ? [h('span', { class: 'pinyin' }, want ? `wǒ yào ${w.pinyin}` : `${w.pinyin} shì shén me yì si?`)] : [])];
}

export function swapView(enc: Of<'swap'>, v: View): HTMLElement {
  return shell('swap',
    scene(v, '',
      h('div', { class: 'jr-figures' },
        svg(travellerArt(108), 'art-wrap jr-figure'),
        bubble(...swapLine(enc, v, 'jr-bubble-hanzi')))),
    h('p', { class: 'jr-ask' }, enc.ask === 'want'
      ? 'A traveller wants to swap. What do they want from your pack?'
      : 'A traveller asks what this means. Hand them the right card.'),
    h('div', { class: 'jr-pack' }, ...enc.pack.map(o => meaningCard(o, v, 'jr-card-item'))));
}

// ---------- gift ----------

export function giftView(enc: Of<'gift'>, v: View): HTMLElement {
  const w = enc.word;
  const ok = h('button', { class: 'btn btn-primary jr-gift-ok', 'data-testid': 'gift-ok' }, 'Got it');
  ok.addEventListener('click', () => v.ok());
  return shell('gift',
    scene(v, '',
      h('div', { class: 'jr-figures' },
        svg(villagerArt(seedOf(w.id) % 97 + 3, 108, true), 'art-wrap jr-figure'),
        bubble(h('span', { class: 'hanzi jr-bubble-hanzi', lang: 'zh-CN' }, '给你！'), h('span', { class: 'jr-bubble-en' }, 'For you!')))),
    h('div', { class: 'panel jr-gift-card' },
      h('span', { class: 'jr-ask' }, h('span', { class: 'tag-new' }, 'New'), ' A villager gives you'),
      h('div', { class: 'jr-gift-row' },
        ...(w.stall ? [svg(foodArt(w.stall.icon, 64), 'art-wrap')] : []),
        hanziText(w, 'jr-gift-hanzi'),
        h('span', { class: 'jr-gift-text' }, pinyinText(w), h('span', { class: 'jr-gift-en' }, w.english))),
      ...(v.listening ? [hearButton(v, w, 'Hear it')] : [])),
    ok);
}

// ---------- gate ----------

function gateRound(r: Encounter, v: View): Node[] {
  if (r.type === 'signpost') {
    return [h('p', { class: 'jr-ask' }, 'Which sign says', h('strong', { class: 'jr-ask-en' }, `${r.goal.english}?`)),
      h('div', { class: 'jr-row3' }, ...r.signs.map(w => hanziChoice(w, v)))];
  }
  if (r.type === 'eavesdrop') {
    const prompt = r.silent
      ? h('div', { class: 'jr-gate-prompt' }, hanziText(r.word, 'jr-gate-hanzi'), ...(v.pinyin(r.word) ? [pinyinText(r.word)] : []))
      : h('div', { class: 'jr-gate-prompt' }, hearButton(v, r.word, 'Hear the guard'));
    return [h('p', { class: 'jr-ask' }, r.silent ? 'The guard asks: what does this mean?' : 'The guard says a word. What does it mean?'),
      prompt, h('div', { class: 'jr-row3' }, ...r.options.map(o => meaningCard(o, v, 'jr-card-small')))];
  }
  if (r.type === 'swap') {
    return [h('p', { class: 'jr-ask' }, r.ask === 'want' ? 'The guard wants a toll:' : 'The guard asks:'),
      h('div', { class: 'jr-gate-prompt' }, ...swapLine(r, v, 'jr-gate-hanzi')),
      h('div', { class: 'jr-row3' }, ...r.pack.map(o => meaningCard(o, v, 'jr-card-small')))];
  }
  return [];
}

export function gateView(enc: Of<'gate'>, round: number, v: View): HTMLElement {
  return shell('gate',
    scene(v, 'jr-gate-scene',
      svg(gateArt(round / enc.rounds.length, 200), 'art-wrap jr-gate-art'),
      h('span', { class: 'chip jr-round' }, `${Math.min(round + 1, enc.rounds.length)} / ${enc.rounds.length}`)),
    h('div', { class: 'jr-timer', 'data-testid': 'gate-timer', role: 'progressbar', 'aria-label': 'Time left' },
      h('div', { class: 'jr-timer-fill' })),
    ...gateRound(enc.rounds[round], v));
}

export function encounterView(enc: Encounter, pos: { step: number; round: number }, v: View): HTMLElement {
  switch (enc.type) {
    case 'signpost': return signpostView(enc, v);
    case 'eavesdrop': return eavesdropView(enc, v);
    case 'toneBridge': return toneBridgeView(enc, pos.step, v);
    case 'swap': return swapView(enc, v);
    case 'gift': return giftView(enc, v);
    case 'gate': return gateView(enc, pos.round, v);
  }
}
