import './styles.css';
import { initAudio } from './core/audio';
import { mulberry32 } from './core/picker';
import { touchStreak } from './core/progress';
import { load, persist } from './core/store';
import { fallingScreen } from './games/falling/view';
import { menuScreen } from './ui/menu';
import { registerScreen, startApp } from './ui/router';
import { localDay, settingsScreen } from './ui/settings';
import { wordsScreen } from './ui/wordsPage';

registerScreen('menu', menuScreen);
registerScreen('words', wordsScreen);
registerScreen('settings', settingsScreen);
registerScreen('falling', fallingScreen);

const root = document.getElementById('app');
if (root) {
  const now = () => Date.now();
  const save = touchStreak(load(), localDay(now()));
  persist(save);
  document.addEventListener('pointerdown', () => initAudio(), { once: true });
  startApp(root, { save, now, rng: mulberry32(now()) });
}
