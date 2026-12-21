import type { Word } from './types';

// Rows: base vowel, then its tone 1-4 marked forms.
const MARKS: Record<string, [string, string, string, string]> = {
  a: ['ā', 'á', 'ǎ', 'à'], e: ['ē', 'é', 'ě', 'è'], i: ['ī', 'í', 'ǐ', 'ì'],
  o: ['ō', 'ó', 'ǒ', 'ò'], u: ['ū', 'ú', 'ǔ', 'ù'], ü: ['ǖ', 'ǘ', 'ǚ', 'ǜ'],
  A: ['Ā', 'Á', 'Ǎ', 'À'], E: ['Ē', 'É', 'Ě', 'È'], I: ['Ī', 'Í', 'Ǐ', 'Ì'],
  O: ['Ō', 'Ó', 'Ǒ', 'Ò'], U: ['Ū', 'Ú', 'Ǔ', 'Ù'], Ü: ['Ǖ', 'Ǘ', 'Ǚ', 'Ǜ'],
};

const MARKED = new Map<string, { base: string; tone: 1 | 2 | 3 | 4 }>();
for (const [base, forms] of Object.entries(MARKS)) {
  forms.forEach((f, i) => MARKED.set(f, { base, tone: (i + 1) as 1 | 2 | 3 | 4 }));
}

export function toneOf(syllable: string): 1 | 2 | 3 | 4 | 5 {
  for (const ch of syllable) {
    const m = MARKED.get(ch);
    if (m) return m.tone;
  }
  return 5;
}

function stripMarks(syllable: string): string {
  return Array.from(syllable).map(ch => MARKED.get(ch)?.base ?? ch).join('');
}

const VOWELS = 'aeiouüAEIOUÜ';

export function toneVariants(syllable: string): [string, string, string, string] {
  const base = Array.from(stripMarks(syllable).replace(/v/g, 'ü'));
  const lower = base.map(c => c.toLowerCase());
  let at = lower.indexOf('a');
  if (at < 0) at = lower.indexOf('e');
  if (at < 0) {
    const o = lower.indexOf('o');
    if (o >= 0 && lower[o + 1] === 'u') at = o;
  }
  if (at < 0) {
    for (let i = base.length - 1; i >= 0; i--) if (VOWELS.includes(base[i])) { at = i; break; }
  }
  const mk = (t: number): string => {
    if (at < 0) return base.join('');
    const copy = base.slice();
    copy[at] = MARKS[base[at]][t];
    return copy.join('');
  };
  return [mk(0), mk(1), mk(2), mk(3)];
}

export function isSingleSyllable(word: Word): boolean {
  return Array.from(word.hanzi).length === 1 && toneOf(word.pinyin) !== 5;
}

/**
 * Single characters whose isolated reading is unsafe for a "which tone?" task: a second common reading
 * (教 jiāo/jiào, 长 cháng/zhǎng, 好 hǎo/hào …), tone sandhi (一, 不), or a voice likely to read them
 * differently alone (喂 wéi/wèi, 都 dōu/dū, 还 hái/huán). Built by going through every single-character
 * word in WORDS; the rest of the classic list is kept so new words are covered too.
 */
export const TONE_AMBIGUOUS: ReadonlySet<string> = new Set(Array.from(
  '喂教长还都行觉得了着地的少为重便乐没好要看中分种数相更干发当空难倒一不' +   // classic multi-reading list
  '和几号说'));                                                                    // also in WORDS: hé/huò, jǐ/jī, hào/háo, shuō/shuì

/** A single-syllable word whose tone the voice will say unambiguously: safe for tone prompts. */
export function toneSafe(word: Word): boolean {
  return isSingleSyllable(word) && !TONE_AMBIGUOUS.has(word.hanzi);
}

const DIGITS = '零一二三四五六七八九';

export function numToHanzi(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 999) throw new RangeError(`numToHanzi: ${n} out of range 0..999`);
  if (n < 10) return DIGITS[n];
  const h = Math.floor(n / 100), t = Math.floor((n % 100) / 10), o = n % 10;
  let out = '';
  if (h) out += DIGITS[h] + '百';
  if (t) out += (t === 1 && !h ? '' : DIGITS[t]) + '十';
  else if (h && o) out += '零';
  if (o) out += DIGITS[o];
  return out;
}

export function quantity(n: number, measure: string): string {
  return (n === 2 ? '两' : numToHanzi(n)) + measure;
}
