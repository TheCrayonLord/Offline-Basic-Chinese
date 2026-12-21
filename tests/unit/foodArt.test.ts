import { describe, expect, test } from 'vitest';
import { WORDS } from '../../src/core/words';
import { FOOD_KEYS, foodArt, customerArt } from '../../src/art/food';

const EMOJI = /\p{Extended_Pictographic}/u;

describe('food art', () => {
  test('every stall icon in WORDS has a drawing', () => {
    const icons = WORDS.filter(w => w.stall).map(w => w.stall!.icon);
    expect(icons.length).toBeGreaterThan(20);
    for (const icon of icons) expect(FOOD_KEYS).toContain(icon);
  });

  test('every key returns an svg string with no emoji', () => {
    for (const key of FOOD_KEYS) {
      const s = foodArt(key);
      expect(s.startsWith('<svg')).toBe(true);
      expect(s).not.toMatch(EMOJI);
    }
  });

  test('drawings are all different', () => {
    const bodies = FOOD_KEYS.map(k => foodArt(k, 64).replace(/class="[^"]*"/, ''));
    expect(new Set(bodies).size).toBe(FOOD_KEYS.length);
  });

  test('size sets the rendered width', () => {
    expect(foodArt(FOOD_KEYS[0], 40)).toMatch(/width="40"/);
  });

  test('an unknown key still returns an svg (a covered plate), never throws', () => {
    expect(foodArt('no_such_food').startsWith('<svg')).toBe(true);
  });
});

describe('customer art', () => {
  test('at least six distinct customers', () => {
    const people = new Set(Array.from({ length: 12 }, (_, i) => customerArt(i, 'calm')));
    expect(people.size).toBeGreaterThanOrEqual(6);
  });

  test('moods differ for the same customer', () => {
    for (let seed = 0; seed < 8; seed++) {
      const moods = (['calm', 'worried', 'happy', 'gone'] as const).map(m => customerArt(seed, m));
      expect(new Set(moods).size).toBe(4);
      for (const m of moods) expect(m.startsWith('<svg')).toBe(true);
    }
  });

  test('the same seed and mood always draws the same person', () => {
    expect(customerArt(5, 'happy')).toBe(customerArt(5, 'happy'));
  });
});
