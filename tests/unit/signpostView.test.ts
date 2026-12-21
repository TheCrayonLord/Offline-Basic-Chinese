// @vitest-environment jsdom
import { describe, expect, test } from 'vitest';
import { skyLightSide } from '../../src/art/journey';
import { WORDS } from '../../src/core/words';
import { signpostView, type View } from '../../src/games/journey/encounterViews';

const view = (scene: string): View => ({
  scene, listening: false, pinyin: () => false, choicePinyin: false, say() {}, choose() {}, ok() {},
});
const signs = WORDS.slice(0, 3);

describe('signpost boards', () => {
  test('the top board points away from the sun or moon', () => {
    for (const scene of ['village', 'market', 'garden', 'bazaar', 'crossroads', 'riverside', 'city', 'teahouse']) {
      const el = signpostView({ type: 'signpost', goal: signs[0], signs }, view(scene));
      const dirs = Array.from(el.querySelectorAll('.jr-sign')).map(b => (b.classList.contains('jr-sign-left') ? 'left' : 'right'));
      expect(dirs).toHaveLength(3);
      const light = skyLightSide(scene);
      if (light) expect(dirs[0]).not.toBe(light);
      expect(dirs[1]).not.toBe(dirs[0]);
      expect(dirs[2]).toBe(dirs[0]);
    }
  });
});
