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

function refreshVoice(): void {
  voice = null;
  try {
    const s = synth();
    if (!s) return;
    voice = Array.from(s.getVoices() ?? []).find(v => typeof v.lang === 'string' && v.lang.toLowerCase().startsWith('zh')) ?? null;
  } catch { voice = null; }
}

/** Call inside the first user tap. Safe to call again (also resets state for tests). */
export function initAudio(): void {
  ctx = null;
  try {
    const AC = typeof AudioContext !== 'undefined' ? AudioContext
      : (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AC) {
      ctx = new AC();
      if (ctx.state === 'suspended') void ctx.resume?.();
    }
  } catch { ctx = null; }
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

export function say(text: string, save: Save): void {
  try {
    if (!listening(save)) return;
    const s = synth();
    if (!s) return;
    s.cancel();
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
    if (ctx.state === 'suspended') void ctx.resume?.();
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
