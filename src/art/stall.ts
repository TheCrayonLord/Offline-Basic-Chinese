// Noodle Stall props: banknotes, the alarm clock, shop upgrades and the awning.
// Same paper-cut look as src/art/ui.ts and src/art/food.ts.

import { PALETTE } from './ui';

const { paper, ink, red, mustard, jade, dusk, paperDeep, redTint, mustardTint, jadeTint, duskTint } = PALETTE;

const L = (w = 3) => `stroke="${ink}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
const P = (d: string, fill: string, w = 3) => `<path d="${d}" fill="${fill}" ${L(w)}/>`;
const S = (d: string, color: string = ink, w = 2) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const wrap = (cls: string, w: number, h: number, size: number, body: string, extra = '') =>
  `<svg class="art ${cls}" viewBox="0 0 ${w} ${h}" width="${size}" height="${Math.round((size * h) / w)}" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg"${extra}>${body}</svg>`;

/** Note colours after the real ones: 10 blue, 20 brown-gold, 50 green, 100 red. */
const NOTE: Record<number, [string, string]> = { 10: [duskTint, dusk], 20: [mustardTint, mustard], 50: [jadeTint, jade], 100: [redTint, red] };

/** A banknote showing `amount` (块), width `size` px. */
export function noteArt(amount: number, size = 96): string {
  const [fill, deep] = NOTE[amount] ?? [paperDeep, mustard];
  const body = P('M4.6 6.4c30-1.6 60.6-1.8 90.8-.4 1 13.6 1.2 27.6.4 41.8-30.6 1.6-61 1.6-91.4.2-.8-14-.8-27.8.2-41.6Z', fill)
    + P('M11 12.2c26-1 52-1.2 78-.2.6 10 .6 20 0 30-26 1-52 1-78 0-.6-10-.6-20 0-29.8Z', 'none', 1.6)
    + `<circle cx="29" cy="27" r="11.4" fill="${paper}" ${L(2.4)}/>`
    + `<circle cx="29" cy="27" r="6" fill="${deep}"/>`
    + S('M23 39.6h12', deep, 2.4)
    + `<text x="68" y="35.4" text-anchor="middle" font-size="23" font-weight="900" fill="${ink}" font-family="-apple-system,'Helvetica Neue',sans-serif">${amount}</text>`
    + S('M49 17.4h38', deep, 1.8);
  return wrap('art-note', 100, 54, size, body);
}

/** An alarm clock with the hour hand on `hour` (1-12) and the minute hand on twelve. */
export function clockArt(hour: number, size = 120): string {
  const a = ((hour % 12) * 30 * Math.PI) / 180;
  const hx = 60 + Math.sin(a) * 22, hy = 64 - Math.cos(a) * 22;
  const ticks = Array.from({ length: 12 }, (_, i) => {
    const t = (i * 30 * Math.PI) / 180, big = i % 3 === 0;
    const r0 = big ? 30 : 33, r1 = 37;
    return S(`M${(60 + Math.sin(t) * r0).toFixed(1)} ${(64 - Math.cos(t) * r0).toFixed(1)}L${(60 + Math.sin(t) * r1).toFixed(1)} ${(64 - Math.cos(t) * r1).toFixed(1)}`, ink, big ? 3.4 : 2);
  }).join('');
  const body = P('M30 100 22 112M90 100l8 12', 'none', 5)
    + P('M24.6 32.6C18 26 20.4 15 30 12.6c5.4-1.4 10 .8 12.6 4.6Z', mustard)
    + P('M95.4 32.6C102 26 99.6 15 90 12.6c-5.4-1.4-10 .8-12.6 4.6Z', mustard)
    + P('M60 14.6c27.8 0 49 21 48.8 49.6-.2 28.4-21.2 48.6-48.8 48.6S11.4 92.6 11.2 64.2C11 35.6 32.2 14.6 60 14.6Z', red)
    + `<circle cx="60" cy="64" r="40" fill="${paper}" ${L(3)}/>`
    + ticks
    + S(`M60 64L${hx.toFixed(1)} ${hy.toFixed(1)}`, ink, 6.4)
    + S('M60 64V33', ink, 3.4)
    + `<circle cx="60" cy="64" r="4.6" fill="${mustard}" ${L(2.4)}/>`
    + S('M17.6 50c3-9 9-16.6 17-21.6', redTint, 3);
  return wrap('art-clock', 120, 120, size, body, ` data-hour="${hour}"`);
}

/** Shop upgrade pictures. */
export function upgradeArt(kind: 'patience' | 'tray', size = 56): string {
  const body = kind === 'patience'
    ? P('M14 6.6h36M14 57.4h36', 'none', 4.4)
      + P('M17 9c0 10 6 15.6 12 20.4 1.6 1.2 1.6 3.6 0 4.8C23 39 17 44.4 17 55h30c0-10.6-6-16-12-20.8-1.6-1.2-1.6-3.6 0-4.8C41 24.6 47 19 47 9Z', paper)
      + P('M23.6 16.6c4.8 2.4 12 2.4 16.8 0-1.6 4.2-5 7.2-8.4 9.4-3.4-2.2-6.8-5.2-8.4-9.4Z', mustard, 2)
      + P('M21.6 52.4c1.4-5.6 6.4-8.6 10.4-9.6 4 1 9 4 10.4 9.6Z', mustard, 2)
      + S('M32 30.4v10', mustard, 2.4)
      + S('M20.6 12.6c.6 3 1.6 5.4 3 7.4', paperDeep, 2.4)
    : P('M5 30.6c17.6-2 36.4-2 54 0l-4.4 14.6c-15 1.8-30.2 1.8-45.2 0Z', mustard)
      + S('M9 37.6c15.4 1.4 30.6 1.4 46 0', ink, 1.8)
      + P('M3.6 29.6c18.6-2.4 38.2-2.4 56.8 0', 'none', 3)
      + P('M14.4 28.6c-.4-6.8 4.4-11 10-11 5.6 0 10 4.2 9.8 11Z', red, 2.6)
      + P('M36 28.6c.2-5.8 3.6-9.6 8-9.6s7.8 3.8 7.8 9.6Z', jade, 2.6)
      + S('M44 19v-4', ink, 2)
      + S('M24.4 17.6v-5M21.4 12.6h6', ink, 2);
  return wrap(`art-upgrade art-upgrade-${kind}`, 64, 64, size, body);
}

/** The red-and-paper scalloped awning along the top of the stall scene; stretches to any width. */
export function awningArt(): string {
  const n = 8, w = 400 / n;
  let stripes = '';
  for (let i = 0; i < n; i++) stripes += `<path d="M${i * w} 0h${w}v26H${i * w}Z" fill="${i % 2 ? paper : red}"/>`;
  let edge = 'M0 24';
  for (let i = 0; i < n; i++) edge += `q${w / 2} 22 ${w} 0`;
  return `<svg class="art art-awning" viewBox="0 0 400 46" preserveAspectRatio="none" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">${stripes}`
    + `<path d="${edge}V0H0Z" fill="none"/>`
    + Array.from({ length: n }, (_, i) => `<path d="M${i * w} 24q${w / 2} 22 ${w} 0Z" fill="${i % 2 ? paper : red}" ${L(3)}/>`).join('')
    + `<path d="M0 25H400" ${L(3)}/></svg>`;
}
