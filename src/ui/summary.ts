import type { Word } from '../core/types';
import { art } from '../art/ui';
import { h, svg } from './dom';

/**
 * End-of-round panel shown by every game. Replaces the contents of `root`.
 * `onHear`, if given, makes each missed word tappable to hear it.
 * `badge`, if given, is shown under the title (e.g. a row of stars).
 * A line may be a ready-made node instead of text (e.g. the Numbers game's list of missed numbers).
 * `againLabel` replaces the "Play again" text when the next step is something else (e.g. the stall shop).
 */
export function showSummary(root: HTMLElement, opts: { title: string; lines: (string | Node)[]; missed: Word[]; onAgain(): void; onMenu(): void;
  onHear?(word: Word): void; againLabel?: string; badge?: Node }): void {
  const again = h('button', { class: 'btn btn-primary', 'data-testid': 'summary-again' }, svg(art('play', 26)), opts.againLabel ?? 'Play again');
  const menu = h('button', { class: 'btn btn-paper', 'data-testid': 'summary-menu' }, 'Menu');
  again.addEventListener('click', () => opts.onAgain());
  menu.addEventListener('click', () => opts.onMenu());

  const missed = opts.missed.map(w => {
    const row = h('button', { class: 'word-row', 'data-word': w.id },
      h('span', { class: 'hanzi word-row-hanzi', lang: 'zh-CN' }, w.hanzi),
      h('span', { class: 'word-row-text' },
        h('span', { class: 'pinyin' }, w.pinyin),
        h('span', { class: 'word-row-en' }, w.english)));
    if (opts.onHear) row.addEventListener('click', () => opts.onHear?.(w));
    return row;
  });

  root.replaceChildren(h('main', { class: 'screen screen-summary', 'data-testid': 'summary' },
    h('section', { class: 'panel summary-panel' },
      h('h1', { class: 'summary-title' }, opts.title),
      ...(opts.badge ? [opts.badge] : []),
      ...opts.lines.map(l => (typeof l === 'string' ? h('p', { class: 'summary-line' }, l) : l))),
    ...(missed.length ? [h('h2', { class: 'section-title' }, 'Words to practise'), h('div', { class: 'word-list' }, ...missed)] : []),
    h('div', { class: 'summary-actions' }, again, menu)));
}
