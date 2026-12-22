import type { Save } from '../core/types';
import type { Rng } from '../core/picker';
import { persist } from '../core/store';

export type ScreenName = 'menu'|'words'|'settings'|'falling'|'stall'|'journey'|'numbers';
export interface App { save: Save; go(screen: ScreenName): void; update(fn: (s: Save) => Save): void; now(): number; rng: Rng }
export type Screen = (root: HTMLElement, app: App) => (() => void) | void;   // returns cleanup

const screens = new Map<ScreenName, Screen>();

export function registerScreen(name: ScreenName, screen: Screen): void {
  screens.set(name, screen);
}

export function hasScreen(name: ScreenName): boolean {
  return screens.has(name);
}

/** Creates the app object and shows the first screen. Screens are in memory only: a reload returns to the menu. */
export function startApp(root: HTMLElement, init: { save: Save; now(): number; rng: Rng }, first: ScreenName = 'menu'): App {
  let cleanup: (() => void) | void;
  const app: App = {
    save: init.save,
    now: init.now,
    rng: init.rng,
    update(fn) {
      app.save = fn(app.save);
      persist(app.save);
    },
    go(name) {
      const screen = screens.get(name) ?? screens.get('menu');
      if (!screen) return;
      try { cleanup?.(); } catch { /* a failing cleanup must not block navigation */ }
      cleanup = undefined;
      root.replaceChildren();
      window.scrollTo(0, 0);
      try {
        cleanup = screen(root, app);
      } catch (err) {
        // a screen that fails to mount must not leave a blank page: fall back to the menu
        console.error(err);
        const menu = screens.get('menu');
        root.replaceChildren();
        if (menu && menu !== screen) cleanup = menu(root, app);
      }
    },
  };
  app.go(first);
  return app;
}
