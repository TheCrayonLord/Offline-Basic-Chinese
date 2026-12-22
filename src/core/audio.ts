import type { Save } from './types';

export type SfxName = 'right' | 'wrong' | 'coin' | 'pop' | 'win' | 'lose';

let ctx: AudioContext | null = null;
let listenersFor: unknown = null;
let voice: SpeechSynthesisVoice | null = null;

function synth(): SpeechSynthesis | null {
  try {
    return typeof speechSynthesis === 'undefined' || !speechSynthesis ? null : speechSynthesis;
  } catch { return null; }
}

// Lower is better; Infinity = unusable (Cantonese and non-Chinese).
function voiceRank(lang: unknown): number {
  if (typeof lang !== 'string') return Infinity;
  const l = lang.toLowerCase().replace('_', '-');
  if (l.startsWith('yue') || l === 'zh-hk' || l.startsWith('zh-hk-')) return Infinity;
  if (l === 'zh-cn' || l.startsWith('zh-cn-') || l.startsWith('cmn')) return 0;
  if (l === 'zh-tw' || l.startsWith('zh-tw-')) return 1;
  return l.startsWith('zh') ? 2 : Infinity;
}

function refreshVoice(): void {
  voice = null;
  try {
    const s = synth();
    if (!s) return;
    let best: SpeechSynthesisVoice | null = null;
    let bestRank = Infinity;
    for (const v of Array.from(s.getVoices() ?? [])) {
      const r = voiceRank(v.lang);
      if (r < bestRank) { best = v; bestRank = r; }
    }
    voice = best;
  } catch { voice = null; }
}

/** Call inside the first user tap. Idempotent: reuses the AudioContext. */
export function initAudio(): void {
  try {
    if (ctx) {
      if (ctx.state !== 'running') void ctx.resume?.();
    } else {
      const AC = typeof AudioContext !== 'undefined' ? AudioContext
        : (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        ctx = new AC();
        if (ctx.state !== 'running') void ctx.resume?.();
      }
    }
  } catch { /* keep whatever ctx we have */ }
  const s = synth();
  if (s && listenersFor !== s) {
    listenersFor = s;
    try { s.addEventListener?.('voiceschanged', refreshVoice); } catch { /* ignore */ }
  }
  refreshVoice();
}

export function canSpeak(): boolean {
  refreshVoice();
  return voice !== null;
}

export function listening(save: Save): boolean {
  return save.settings.sound && canSpeak();
}

export const SOUND_OFF_HINT = 'Sound is off: listening tasks become reading, tone practice is skipped.';
export const NO_VOICE_HINT = 'No Chinese voice found on this device: tone practice is skipped. '
  + 'See Settings > Accessibility > Spoken Content > Voices.';

/** Why spoken Chinese is not available, or null when it works. */
export function soundHint(save: Save): string | null {
  if (!save.settings.sound) return SOUND_OFF_HINT;
  return canSpeak() ? null : NO_VOICE_HINT;
}

let speechUnlocked = false;

/**
 * Call inside a user gesture. Starts or resumes the AudioContext and, once, speaks a silent empty
 * utterance so iOS lets later speech through (skipped when `activating` is false).
 * Returns true when both are done.
 */
export function unlockAudio(activating = true): boolean {
  initAudio();
  const s = synth();
  if (activating && !speechUnlocked) {
    speechUnlocked = true;
    try {
      if (s && typeof SpeechSynthesisUtterance !== 'undefined') {
        const u = new SpeechSynthesisUtterance('');
        u.volume = 0;
        s.speak(u);
      }
    } catch { /* never throws */ }
  }
  return speechUnlocked && (!ctx || ctx.state === 'running');
}

const UNLOCK_EVENTS = ['touchend', 'click', 'pointerdown'] as const;

/** Unlocks audio on the first taps (touchend and click are user activations on iOS; pointerdown is not). */
export function installAudioUnlock(target: EventTarget): void {
  const handler = (ev: Event) => {
    // the silent utterance only counts inside a real user activation, so not on pointerdown
    if (unlockAudio(ev.type !== 'pointerdown')) for (const e of UNLOCK_EVENTS) target.removeEventListener(e, handler, true);
  };
  for (const e of UNLOCK_EVENTS) target.addEventListener(e, handler, true);
}

export function say(text: string, save: Save): void {
  try {
    if (!listening(save)) return;
    const s = synth();
    if (!s) return;
    // cancel() straight before speak() in the same tick can swallow the new utterance on iOS
    if (s.speaking || s.pending) s.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-CN';
    u.rate = 0.8;
    if (voice) u.voice = voice;
    s.speak(u);
  } catch { /* silent */ }
}

// [frequency Hz, start offset s, duration s]
const NOTES: Record<SfxName, { type: OscillatorType; notes: [number, number, number][] }> = {
  right: { type: 'sine', notes: [[660, 0, 0.1], [880, 0.09, 0.16]] },
  wrong: { type: 'sawtooth', notes: [[220, 0, 0.12], [165, 0.11, 0.2]] },
  coin: { type: 'square', notes: [[988, 0, 0.07], [1319, 0.07, 0.2]] },
  pop: { type: 'sine', notes: [[520, 0, 0.06]] },
  win: { type: 'triangle', notes: [[523, 0, 0.12], [659, 0.12, 0.12], [784, 0.24, 0.12], [1047, 0.36, 0.3]] },
  lose: { type: 'triangle', notes: [[392, 0, 0.18], [330, 0.18, 0.18], [262, 0.36, 0.34]] },
};

export function sfx(name: SfxName, save: Save): void {
  try {
    if (!save.settings.sound || !ctx) return;
    if (ctx.state !== 'running') void ctx.resume?.();
    const { type, notes } = NOTES[name];
    const t0 = ctx.currentTime;
    for (const [freq, at, dur] of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0 + at);
      gain.gain.setValueAtTime(0.0001, t0 + at);
      gain.gain.linearRampToValueAtTime(0.18, t0 + at + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0 + at);
      osc.stop(t0 + at + dur + 0.02);
    }
  } catch { /* silent */ }
}

/** What this device reports about sound, for the Settings test button. */
export function audioStatus(): string {
  const s = synth();
  let voices = 0;
  try { voices = s ? Array.from(s.getVoices() ?? []).length : 0; } catch { /* ignore */ }
  refreshVoice();
  const nav = globalThis.navigator as (Navigator & { standalone?: boolean }) | undefined;
  return [
    `speech ${s ? 'yes' : 'no'}`,
    `voices ${voices}`,
    `chinese ${voice ? `${voice.name} (${voice.lang})` : 'none'}`,
    `beeps ${ctx ? ctx.state : 'none'}`,
    `app ${nav?.standalone ? 'home-screen' : 'browser'}`,
  ].join(' · ');
}

/**
 * Call inside a tap. Plays a beep and speaks 你好 even when no Chinese voice was found,
 * and reports what the speech engine did through `report`.
 */
export function testSound(report: (line: string) => void): void {
  initAudio();
  try {
    if (ctx) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 660;
      const t0 = ctx.currentTime;
      gain.gain.setValueAtTime(0.2, t0);
      gain.gain.setValueAtTime(0.2, t0 + 0.2);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.25);   // fade out: a hard stop clicks
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.27);
    }
  } catch { /* ignore */ }
  const s = synth();
  if (!s || typeof SpeechSynthesisUtterance === 'undefined') { report('voice: not supported'); return; }
  try {
    const u = new SpeechSynthesisUtterance('你好');
    u.lang = 'zh-CN';
    u.rate = 0.8;
    if (voice) u.voice = voice;
    u.onstart = () => report('voice: started');
    u.onend = () => report('voice: finished');
    u.onerror = e => report(`voice: error ${(e as SpeechSynthesisErrorEvent).error ?? ''}`);
    report('voice: asked');
    // cancel() straight before speak() in the same tick can swallow the new utterance on iOS:
    // cancel only when something is playing, and then speak a moment later
    if (s.speaking || s.pending) {
      s.cancel();
      setTimeout(() => { try { s.speak(u); } catch (e) { report(`voice: failed ${String(e)}`); } }, 80);
    } else {
      s.speak(u);
    }
  } catch (e) { report(`voice: failed ${String(e)}`); }
}
