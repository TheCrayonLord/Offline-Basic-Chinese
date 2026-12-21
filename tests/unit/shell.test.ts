// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { mulberry32 } from '../../src/core/picker';
import { newSave, touchStreak } from '../../src/core/progress';
import { watchResume } from '../../src/ui/lifecycle';
import { registerScreen, startApp } from '../../src/ui/router';

afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

describe('router', () => {
  test('a screen that throws on mount falls back to the menu', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    registerScreen('menu', root => { root.append(Object.assign(document.createElement('p'), { textContent: 'menu here' })); });
    registerScreen('words', () => { throw new Error('broken screen'); });
    const root = document.createElement('div');
    const app = startApp(root, { save: newSave(), now: () => 0, rng: mulberry32(1) });
    expect(() => app.go('words')).not.toThrow();
    expect(root.textContent).toBe('menu here');
  });
});

describe('resume', () => {
  test('coming back to a visible page on a new day touches the streak', () => {
    let now = new Date(2026, 11, 21, 23, 0).getTime();
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    registerScreen('menu', () => {});
    const save = touchStreak(newSave(), '2026-12-21');
    const app = startApp(document.createElement('div'), { save, now: () => now, rng: mulberry32(1) });
    const stop = watchResume(document, app);
    let state: DocumentVisibilityState = 'hidden';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    now += 2 * 3_600_000;                 // past midnight
    document.dispatchEvent(new Event('visibilitychange'));
    expect(app.save.streak).toEqual({ count: 1, lastDay: '2026-12-21' });   // hidden: nothing yet
    state = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(app.save.streak).toEqual({ count: 2, lastDay: '2026-12-22' });
    stop();
  });
});
