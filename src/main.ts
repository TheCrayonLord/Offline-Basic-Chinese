import './styles.css';
import { installAudioUnlock } from './core/audio';
import { mulberry32 } from './core/picker';
import { touchStreak } from './core/progress';
import { load, persist } from './core/store';
import { fallingScreen } from './games/falling/view';
import { journeyScreen } from './games/journey/view';
import { numbersScreen } from './games/numbers/view';
import { stallScreen } from './games/stall/view';
import { menuScreen } from './ui/menu';
import { watchResume } from './ui/lifecycle';
import { registerScreen, startApp } from './ui/router';
import { localDay, settingsScreen } from './ui/settings';
import { wordsScreen } from './ui/wordsPage';

registerScreen('menu', menuScreen);
registerScreen('words', wordsScreen);
registerScreen('settings', settingsScreen);
registerScreen('falling', fallingScreen);
registerScreen('stall', stallScreen);
registerScreen('journey', journeyScreen);
registerScreen('numbers', numbersScreen);

const root = document.getElementById('app');
if (root) {
  const now = () => Date.now();
  const save = touchStreak(load(), localDay(now()));
  persist(save);
  installAudioUnlock(document);
  const app = startApp(root, { save, now, rng: mulberry32(now()) });
  watchResume(document, app);
}
