// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { initAudio, canSpeak, listening, say, sfx } from '../../src/core/audio';
import { newSave } from '../../src/core/progress';

class FakeUtterance { text: string; lang = ''; rate = 1; voice: unknown = null; constructor(t: string) { this.text = t; } }

function stubSpeech(voices: unknown[], speak: (u: FakeUtterance) => void = () => {}) {
  const synth = { getVoices: () => voices, speak: vi.fn(speak), cancel: vi.fn(), addEventListener: vi.fn() };
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  return synth;
}

beforeEach(() => { vi.stubGlobal('AudioContext', undefined); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('audio', () => {
  test('no speechSynthesis means silent, not broken', () => {
    vi.stubGlobal('speechSynthesis', undefined); initAudio();
    expect(canSpeak()).toBe(false); expect(listening(newSave())).toBe(false);
    expect(() => say('你好', newSave())).not.toThrow();
  });
  test('functions are safe before initAudio', () => {
    vi.stubGlobal('speechSynthesis', undefined);
    expect(() => { canSpeak(); say('你好', newSave()); sfx('win', newSave()); }).not.toThrow();
  });
  test('empty voice list means silent', () => {
    const s = stubSpeech([]); initAudio();
    expect(canSpeak()).toBe(false);
    say('你好', newSave());
    expect(s.speak).not.toHaveBeenCalled();
  });
  test('non-Chinese voices only means silent', () => {
    stubSpeech([{ lang: 'en-US' }]); initAudio();
    expect(canSpeak()).toBe(false);
  });
  test('a zh voice is used at rate 0.8', () => {
    const voice = { lang: 'zh-CN' };
    const s = stubSpeech([{ lang: 'en-US' }, voice]); initAudio();
    expect(canSpeak()).toBe(true);
    say('你好', newSave());
    expect(s.cancel).toHaveBeenCalled();
    expect(s.speak).toHaveBeenCalledTimes(1);
    const u = s.speak.mock.calls[0][0] as FakeUtterance;
    expect(u.text).toBe('你好'); expect(u.lang).toBe('zh-CN'); expect(u.rate).toBe(0.8); expect(u.voice).toBe(voice);
  });
  test('voices arriving late are picked up', () => {
    const voices: unknown[] = [];
    vi.stubGlobal('speechSynthesis', { getVoices: () => voices, speak: vi.fn(), cancel: vi.fn(), addEventListener: vi.fn() });
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
    initAudio(); expect(canSpeak()).toBe(false);
    voices.push({ lang: 'zh-TW' }); expect(canSpeak()).toBe(true);
  });
  test('sound off never speaks', () => {
    const s = stubSpeech([{ lang: 'zh-CN' }]); initAudio();
    const save = newSave(); save.settings.sound = false;
    expect(listening(save)).toBe(false);
    say('你好', save);
    expect(s.speak).not.toHaveBeenCalled();
  });
  test('speak throwing is swallowed', () => {
    stubSpeech([{ lang: 'zh-CN' }], () => { throw new Error('boom'); }); initAudio();
    expect(() => say('你好', newSave())).not.toThrow();
  });
  test('getVoices throwing means silent', () => {
    vi.stubGlobal('speechSynthesis', { getVoices: () => { throw new Error('x'); }, speak: vi.fn(), cancel: vi.fn() });
    initAudio();
    expect(canSpeak()).toBe(false);
  });
  test('sfx with no AudioContext is a no-op; with sound off does not touch the context', () => {
    initAudio();
    expect(() => sfx('right', newSave())).not.toThrow();
    const osc = { type: '', frequency: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() }, connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
    const gain = { gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn() };
    const ctx = { currentTime: 0, state: 'running', destination: {}, resume: vi.fn(), createOscillator: vi.fn(() => osc), createGain: vi.fn(() => gain) };
    vi.stubGlobal('AudioContext', function () { return ctx; });
    initAudio();
    const off = newSave(); off.settings.sound = false;
    sfx('coin', off);
    expect(ctx.createOscillator).not.toHaveBeenCalled();
    sfx('coin', newSave());
    expect(ctx.createOscillator).toHaveBeenCalled();
    expect(osc.start).toHaveBeenCalled();
  });
  test('sfx swallows errors from the context', () => {
    vi.stubGlobal('AudioContext', function () { return { currentTime: 0, state: 'running', createOscillator: () => { throw new Error('x'); } }; });
    initAudio();
    expect(() => sfx('lose', newSave())).not.toThrow();
  });
});
