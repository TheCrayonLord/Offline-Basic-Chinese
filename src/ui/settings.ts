import { newSave, touchStreak } from '../core/progress';
import type { Save } from '../core/types';
import { art } from '../art/ui';
import { audioStatus, soundHint, testSound } from '../core/audio';
import type { Screen } from './router';
import { h, svg, topBar } from './dom';

export function localDay(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const PINYIN: { value: Save['settings']['pinyin']; label: string }[] = [
  { value: 'always', label: 'Always' },
  { value: 'mistake', label: 'After a mistake' },
  { value: 'never', label: 'Never' },
];

export const settingsScreen: Screen = (root, app) => {
  const screen = h('main', { class: 'screen screen-settings', 'data-testid': 'settings-screen' });

  // made once: a re-render (toggling a setting) must not lose a test result that is still arriving
  const status = h('p', { class: 'setting-hint', 'data-testid': 'sound-status' });

  const render = () => {
    const { settings } = app.save;
    const hint = soundHint(app.save);

    const sound = h('button', { class: 'switch', 'data-testid': 'sound-toggle', 'aria-pressed': String(settings.sound),
      'aria-label': 'Sound' }, h('span', { class: 'switch-knob' }));
    sound.addEventListener('click', () => {
      app.update(s => ({ ...s, settings: { ...s.settings, sound: !s.settings.sound } }));
      render();
    });

    const test = h('button', { class: 'btn btn-paper', 'data-testid': 'sound-test' }, 'Test sound');
    test.addEventListener('click', () => {
      testSound(line => { status.textContent = `${audioStatus()} · ${line}`; });
    });

    const seg = PINYIN.map(p => {
      const b = h('button', { class: 'seg-btn', 'data-testid': `pinyin-${p.value}`, 'aria-pressed': String(settings.pinyin === p.value) }, p.label);
      b.addEventListener('click', () => {
        app.update(s => ({ ...s, settings: { ...s.settings, pinyin: p.value } }));
        render();
      });
      return b;
    });

    const reset = h('button', { class: 'btn btn-danger', 'data-testid': 'reset' }, 'Reset progress');
    reset.addEventListener('click', () => confirmReset(screen, () => {
      // Clears progress; keeps the player's settings, and today still counts as played.
      app.update(s => touchStreak({ ...newSave(), settings: s.settings }, localDay(app.now())));
      app.go('menu');
    }));

    screen.replaceChildren(
      topBar('Settings', () => app.go('menu')),
      h('section', { class: 'panel' },
        h('div', { class: 'setting-row' },
          svg(art('speaker', 34)),
          h('span', { class: 'setting-text' },
            h('span', { class: 'setting-label' }, 'Sound'),
            h('span', { class: 'setting-hint' }, 'Spoken Chinese and sound effects')),
          sound),
        ...(hint ? [h('p', { class: 'sound-hint', 'data-testid': 'sound-hint', role: 'note' }, hint)] : []),
        test, status),
      h('section', { class: 'panel' },
        h('div', { class: 'setting-label' }, 'Show pinyin'),
        h('div', { class: 'setting-hint' }, 'Under characters in the games'),
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Show pinyin' }, ...seg)),
      h('section', { class: 'panel panel-quiet' },
        h('div', { class: 'setting-label' }, 'Start over'),
        h('div', { class: 'setting-hint' }, 'Forget every word, coin, stage and score on this phone.'),
        reset));
  };

  render();
  root.append(screen);
};

function confirmReset(host: HTMLElement, onYes: () => void): void {
  const cancel = h('button', { class: 'btn btn-paper', 'data-testid': 'reset-cancel' }, 'Keep it');
  const yes = h('button', { class: 'btn btn-danger', 'data-testid': 'reset-confirm' }, 'Reset');
  const dialog = h('div', { class: 'overlay' },
    h('div', { class: 'dialog', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'reset-title' },
      h('h2', { class: 'dialog-title', id: 'reset-title' }, 'Reset all progress?'),
      h('p', { class: 'dialog-text' }, 'This cannot be undone.'),
      h('div', { class: 'dialog-actions' }, cancel, yes)));
  cancel.addEventListener('click', () => dialog.remove());
  yes.addEventListener('click', () => { dialog.remove(); onYes(); });
  host.append(dialog);
  cancel.focus();
}
