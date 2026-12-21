import { say } from '../core/audio';
import { isOpen } from '../core/progress';
import { SET_NAMES, WORDS } from '../core/words';
import type { Word } from '../core/types';
import type { Screen } from './router';
import { h, topBar } from './dom';

/** Five pips, the first `level` filled. */
export function strengthPips(level: number): HTMLElement {
  const pips = Array.from({ length: 5 }, (_, i) => h('span', { class: i < level ? 'pip pip-on' : 'pip' }));
  return h('span', { class: 'pips', 'aria-label': `strength ${level} of 5` }, ...pips);
}

export const wordsScreen: Screen = (root, app) => {
  const open = WORDS.filter(w => isOpen(app.save, w));
  const met = open.filter(w => app.save.words[w.id]).length;

  const bySet = new Map<number, Word[]>();
  for (const w of open) bySet.set(w.set, [...(bySet.get(w.set) ?? []), w]);

  const sections = [...bySet.entries()].sort(([a], [b]) => a - b).map(([set, words]) => {
    const rows = words.map(w => {
      const level = app.save.words[w.id]?.level ?? 0;
      const row = h('button', { class: 'word-row', 'data-word': w.id, 'data-level': String(level),
        'aria-label': `${w.hanzi}, ${w.pinyin}, ${w.english}, strength ${level}` },
        h('span', { class: 'hanzi word-row-hanzi', lang: 'zh-CN' }, w.hanzi),
        h('span', { class: 'word-row-text' },
          h('span', { class: 'pinyin' }, w.pinyin),
          h('span', { class: 'word-row-en' }, w.english)),
        app.save.words[w.id] ? strengthPips(level) : h('span', { class: 'tag-new' }, 'new'));
      row.addEventListener('click', () => say(w.hanzi, app.save));
      return row;
    });
    return h('section', { class: 'word-set' },
      h('h2', { class: 'section-title' }, `${set}. ${SET_NAMES[set - 1] ?? ''}`),
      h('div', { class: 'word-list' }, ...rows));
  });

  root.append(h('main', { class: 'screen screen-words', 'data-testid': 'words-screen' },
    topBar('Words', () => app.go('menu')),
    h('p', { class: 'screen-note' }, `${open.length} open words, ${met} met. Tap a word to hear it.`),
    ...sections));
};
