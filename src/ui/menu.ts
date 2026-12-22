import { art, type UiArt } from '../art/ui';
import { soundHint } from '../core/audio';
import { WORDS } from '../core/words';
import type { Save } from '../core/types';
import { hasScreen, type App, type Screen, type ScreenName } from './router';
import { h, svg } from './dom';

interface GameCard {
  game: Extract<ScreenName, 'falling' | 'stall' | 'journey' | 'numbers'>;
  title: string; hanzi: string; pic: UiArt;
  status(save: Save): string;
}

// Order follows the menu sketch in the spec.
const GAMES: GameCard[] = [
  { game: 'stall', title: 'Noodle Stall', hanzi: '面摊', pic: 'cardStall',
    status: s => `Day ${s.stall.day} · ${s.coins} 块` },
  { game: 'falling', title: 'Falling Characters', hanzi: '字雨', pic: 'cardFalling',
    status: s => `Best ${s.fallingBest.toLocaleString('en-US')}` },
  { game: 'journey', title: 'Journey', hanzi: '旅程', pic: 'cardJourney',
    status: s => `Stage ${s.journey.stage} of 12` },
  { game: 'numbers', title: 'Numbers', hanzi: '数字', pic: 'cardNumbers',
    status: s => `Level ${s.numbers.level} of 6` },
];

export const menuScreen: Screen = (root, app) => {
  const { save } = app;
  const met = Object.keys(save.words).length;

  const streak = h('div', { class: 'chip chip-streak', 'data-testid': 'streak', 'aria-label': `${save.streak.count} day streak` },
    svg(art('flame', 26)), h('span', {}, String(save.streak.count)));

  const head = h('header', { class: 'menu-head' },
    h('div', { class: 'menu-brand' },
      h('h1', { class: 'menu-title', lang: 'zh-CN' }, '学中文'),
      h('p', { class: 'menu-sub' }, 'xué zhōngwén · street-market Mandarin')),
    streak);

  const cards = GAMES.map(g => {
    const ready = hasScreen(g.game);
    const card = h('button', { class: `game-card game-card-${g.game}`, 'data-game': g.game, disabled: !ready },
      svg(art(g.pic, 112), 'game-card-art'),
      h('span', { class: 'game-card-text' },
        h('span', { class: 'game-card-hanzi', lang: 'zh-CN' }, g.hanzi),
        h('span', { class: 'game-card-title' }, g.title),
        h('span', { class: 'game-card-status' }, ready ? g.status(save) : 'Coming soon')));
    if (ready) card.addEventListener('click', () => app.go(g.game));
    return card;
  });

  const wordsBtn = h('button', { class: 'btn btn-paper menu-words', 'data-testid': 'open-words' },
    svg(art('words', 30)),
    h('span', {}, 'Words '),
    h('span', { class: 'menu-count', 'data-testid': 'word-count' }, `${met} / ${WORDS.length}`));
  wordsBtn.addEventListener('click', () => app.go('words'));

  const gear = h('button', { class: 'btn-icon btn-icon-paper', 'data-testid': 'open-settings', 'aria-label': 'Settings' }, svg(art('gear', 32)));
  gear.addEventListener('click', () => app.go('settings'));

  const banner = h('div', { class: 'sound-banner-slot' });
  const stopNote = soundNote(banner, app);
  root.append(h('main', { class: 'screen screen-menu', 'data-testid': 'menu-screen' },
    head,
    banner,
    h('nav', { class: 'game-list', 'aria-label': 'Games' }, ...cards),
    h('footer', { class: 'menu-foot' }, wordsBtn, gear)));
  return stopNote;
};

/** How long to wait for the voice list before saying there is no Chinese voice (it loads late on some devices). */
const VOICE_WAIT_MS = 1500;

/**
 * Once ever, the first time the app runs without usable sound, the menu explains what that means.
 * Remembered in the save as settings.soundHintSeen.
 */
function soundNote(slot: HTMLElement, app: App): () => void {
  let timer = 0;
  const show = () => {
    const hint = soundHint(app.save);
    if (!hint || app.save.settings.soundHintSeen) return;
    app.update(s => ({ ...s, settings: { ...s.settings, soundHintSeen: true } }));
    const ok = h('button', { class: 'btn btn-paper', 'data-testid': 'sound-banner-ok' }, 'Got it');
    const panel = h('section', { class: 'panel sound-banner', 'data-testid': 'sound-banner', role: 'note' }, h('p', {}, hint), ok);
    ok.addEventListener('click', () => panel.remove());
    slot.replaceChildren(panel);
  };
  if (!app.save.settings.soundHintSeen) {
    if (!app.save.settings.sound) show();
    else timer = window.setTimeout(show, VOICE_WAIT_MS);
  }
  return () => window.clearTimeout(timer);
}
