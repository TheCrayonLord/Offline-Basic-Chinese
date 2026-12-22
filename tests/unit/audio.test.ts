// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { newSave } from '../../src/core/progress';

class FakeUtterance { text: string; lang = ''; rate = 1; volume = 1; voice: unknown = null; constructor(t: string) { this.text = t; } }

function stubSpeech(voices: unknown[], speak: (u: FakeUtterance) => void = () => {}) {
  const synth = { getVoices: () => voices, speak: vi.fn(speak), cancel: vi.fn(), addEventListener: vi.fn(), speaking: false, pending: false };
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  return synth;
}

type Audio = typeof import('../../src/core/audio');
let unlockAudio: Audio['unlockAudio'], installAudioUnlock: Audio['installAudioUnlock'], soundHint: Audio['soundHint'];
let initAudio: typeof import('../../src/core/audio').initAudio, canSpeak: typeof import('../../src/core/audio').canSpeak,
  listening: typeof import('../../src/core/audio').listening, say: typeof import('../../src/core/audio').say, sfx: typeof import('../../src/core/audio').sfx;
beforeEach(async () => {
  vi.stubGlobal('AudioContext', undefined);
  vi.resetModules();
  ({ initAudio, canSpeak, listening, say, sfx, unlockAudio, installAudioUnlock, soundHint } = await import('../../src/core/audio'));
});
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
    expect(s.cancel).not.toHaveBeenCalled();   // nothing was speaking: no cancel() right before speak()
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
  test('voice ranking prefers zh-CN over zh-TW and zh-HK', () => {
    const cn = { lang: 'zh-CN' };
    const s = stubSpeech([{ lang: 'zh-HK' }, { lang: 'zh-TW' }, cn]); initAudio();
    say('你好', newSave());
    expect((s.speak.mock.calls[0][0] as FakeUtterance).voice).toBe(cn);
  });
  test('zh_CN and cmn voices count as Mandarin; zh-TW beats unknown zh', () => {
    const tw = { lang: 'zh-TW' };
    stubSpeech([{ lang: 'zh-XX' }, tw]); initAudio();
    expect(canSpeak()).toBe(true);
    const s2 = stubSpeech([{ lang: 'zh-TW' }, { lang: 'cmn-Hans-CN' }]); initAudio(); say('好', newSave());
    expect((s2.speak.mock.calls[0][0] as FakeUtterance).voice).toEqual({ lang: 'cmn-Hans-CN' });
    const us = stubSpeech([{ lang: 'zh_CN' }, { lang: 'zh-TW' }]); initAudio(); say('好', newSave());
    expect((us.speak.mock.calls[0][0] as FakeUtterance).voice).toEqual({ lang: 'zh_CN' });
  });
  test('only Cantonese voices means silent', () => {
    stubSpeech([{ lang: 'zh-HK' }, { lang: 'yue-Hant-HK' }]); initAudio();
    expect(canSpeak()).toBe(false);
  });
  test('initAudio is idempotent: one AudioContext', () => {
    const ctor = vi.fn(function () { return { currentTime: 0, state: 'suspended', resume: vi.fn() }; });
    vi.stubGlobal('AudioContext', ctor);
    initAudio(); initAudio(); initAudio();
    expect(ctor).toHaveBeenCalledTimes(1);
  });
  test('sfx resumes a non-running (interrupted) context', () => {
    const resume = vi.fn();
    const osc = { frequency: { setValueAtTime: vi.fn() }, connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
    const gain = { gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn() };
    vi.stubGlobal('AudioContext', function () { return { currentTime: 0, state: 'interrupted', destination: {}, resume, createOscillator: () => osc, createGain: () => gain }; });
    initAudio(); resume.mockClear();
    sfx('pop', newSave());
    expect(resume).toHaveBeenCalled();
  });

  test('say cancels only when something is speaking or queued', () => {
    const s = stubSpeech([{ lang: 'zh-CN' }]); initAudio();
    s.speaking = true; say('一', newSave());
    expect(s.cancel).toHaveBeenCalledTimes(1);
    s.speaking = false; s.pending = true; say('二', newSave());
    expect(s.cancel).toHaveBeenCalledTimes(2);
    s.pending = false; say('三', newSave());
    expect(s.cancel).toHaveBeenCalledTimes(2);
    expect(s.speak).toHaveBeenCalledTimes(3);
  });
  test('unlock on touchend speaks one silent empty utterance and keeps listening until the context runs', () => {
    const s = stubSpeech([{ lang: 'zh-CN' }]);
    const ctx = { currentTime: 0, state: 'suspended', resume: vi.fn() };
    vi.stubGlobal('AudioContext', function () { return ctx; });
    const target = new EventTarget();
    installAudioUnlock(target);
    target.dispatchEvent(new Event('touchend'));
    expect(s.speak).toHaveBeenCalledTimes(1);
    const u = s.speak.mock.calls[0][0] as FakeUtterance;
    expect(u.text).toBe(''); expect(u.volume).toBe(0);
    expect(ctx.resume).toHaveBeenCalled();
    ctx.state = 'running';
    ctx.resume.mockClear();
    target.dispatchEvent(new Event('click'));        // still installed: context checked again, now running
    expect(s.speak).toHaveBeenCalledTimes(1);        // the speech unlock happens once
    target.dispatchEvent(new Event('pointerdown'));  // removed after the context ran
    expect(ctx.resume).not.toHaveBeenCalled();
  });
  test('pointerdown does not use up the speech unlock: the silent utterance waits for touchend', () => {
    const s = stubSpeech([{ lang: 'zh-CN' }]);
    const ctx = { currentTime: 0, state: 'running', resume: vi.fn() };
    vi.stubGlobal('AudioContext', function () { return ctx; });
    const target = new EventTarget();
    installAudioUnlock(target);
    target.dispatchEvent(new Event('pointerdown'));
    expect(s.speak).not.toHaveBeenCalled();
    target.dispatchEvent(new Event('touchend'));
    expect(s.speak).toHaveBeenCalledTimes(1);
    target.dispatchEvent(new Event('click'));        // listeners removed once both are done
    expect(s.speak).toHaveBeenCalledTimes(1);
  });
  test('unlock never throws, even when speaking throws', () => {
    stubSpeech([{ lang: 'zh-CN' }], () => { throw new Error('nope'); });
    expect(() => unlockAudio()).not.toThrow();
    vi.stubGlobal('speechSynthesis', undefined);
    expect(() => unlockAudio()).not.toThrow();
  });
  test('soundHint explains missing sound, and is null when speech works', () => {
    const off = newSave(); off.settings.sound = false;
    stubSpeech([{ lang: 'zh-CN' }]); initAudio();
    expect(soundHint(newSave())).toBeNull();
    expect(soundHint(off)).toMatch(/^Sound is off: listening tasks become reading, tone practice is skipped\.$/);
    stubSpeech([{ lang: 'en-US' }]); initAudio();
    expect(soundHint(newSave())).toMatch(/^No Chinese voice found on this device: tone practice is skipped\. See Settings > Accessibility > Spoken Content > Voices\.$/);
  });
});

describe('testSound', () => {
  test('does not cancel when nothing is playing, and waits after a cancel when something is', async () => {
    const { testSound } = await import('../../src/core/audio');
    const calls: string[] = [];
    const fake = { speaking: false, pending: false, getVoices: () => [], addEventListener() {},
      cancel: () => { calls.push('cancel'); }, speak: () => { calls.push('speak'); } };
    vi.stubGlobal('speechSynthesis', fake);
    vi.stubGlobal('SpeechSynthesisUtterance', class { lang = ''; rate = 1; voice = null; onstart = null; onend = null; onerror = null; constructor(public text: string) {} });
    vi.useFakeTimers();
    try {
      testSound(() => {});
      expect(calls).toEqual(['speak']);
      calls.length = 0;
      fake.speaking = true;
      testSound(() => {});
      expect(calls).toEqual(['cancel']);
      vi.advanceTimersByTime(100);
      expect(calls).toEqual(['cancel', 'speak']);
    } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
  });
});
