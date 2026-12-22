// Shared UI artwork: original inline SVG in the paper-cut street-market poster style.
// Flat shapes, thick ink outline with round joins, slightly wobbly hand-cut edges,
// palette limited to the colours below and tints of them.

export const PALETTE = {
  paper: '#fff8ee',
  ink: '#2b2118',
  red: '#c8442c',
  mustard: '#e0a526',
  jade: '#3f8f7b',
  dusk: '#35507a',
  // tints
  paperDeep: '#f4e6cf',
  redTint: '#e9a08a',
  mustardTint: '#f3d48a',
  jadeTint: '#a9d1c3',
  duskTint: '#8fa3c4',
} as const;

const { paper, ink, red, mustard, jade, dusk, paperDeep, redTint, mustardTint, jadeTint, duskTint } = PALETTE;

export type UiArt =
  | 'heart' | 'heartEmpty' | 'coin' | 'star' | 'starEmpty' | 'flame' | 'speaker' | 'gear'
  | 'lock' | 'back' | 'pause' | 'play' | 'words'
  | 'cardFalling' | 'cardStall' | 'cardJourney' | 'cardNumbers';

/** Outline attributes shared by every shape. */
const line = (w = 3) => `stroke="${ink}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;

const HEART = 'M24 41C13 33 6.5 26 7.5 17.5 8.5 10 16.5 7.5 21 11.5c1.5 1.3 2.5 2.6 3 3.8.6-1.3 1.7-2.6 3.3-3.8 4.8-3.7 12.4-1.3 13.3 6 1 8.6-5.7 15.6-16.6 23.5Z';
const FRAME = 'M6 9.5c36-3.6 72-3.4 108-.8 1.6 25 2 51 .8 78.6-36 2.4-72 2.6-108 .6C5 61 4.8 35 6 9.5Z';
/** Card frame outline, drawn last so it sits over the scene. */
const frameLine = () => `<path d="${FRAME}" fill="none" ${line()}/>`;
const STAR = 'M24 6.5 29 18.2 41.5 19.6 32 27.8 34.8 40.4 24 33.6 13 40.2 16.2 27.6 6.6 19.2 19.3 18.3Z';

interface Spec { box: [number, number]; body: string }

const ICONS: Record<UiArt, Spec> = {
  heart: {
    box: [48, 48],
    body: `<path d="${HEART}" fill="${red}" ${line()}/>
      <path d="M13.5 16.5c.6-2.6 2.8-4 5-3.6" fill="none" stroke="${redTint}" stroke-width="3" stroke-linecap="round"/>`,
  },
  heartEmpty: {
    box: [48, 48],
    body: `<path d="${HEART}" fill="${paperDeep}" ${line()}/>`,
  },
  coin: {
    box: [48, 48],
    body: `<path d="M24 6.5c10 0 17.5 7.6 17.4 17.6C41.3 34 33.8 41.6 24 41.5 14 41.4 6.6 34 6.6 24 6.6 14 14.2 6.5 24 6.5Z" fill="${mustard}" ${line()}/>
      <path d="M24 11.5c7 0 12.4 5.5 12.4 12.5S31 36.5 24 36.5 11.6 31 11.6 24 17 11.5 24 11.5Z" fill="none" stroke="${ink}" stroke-width="1.6" stroke-dasharray="2.5 3"/>
      <path d="M19.2 19.4 28.6 19 28.9 28.6 19.3 28.9Z" fill="${paper}" ${line(2.6)}/>
      <path d="M12.8 17.5c1-2.4 2.6-4.2 4.6-5.4" fill="none" stroke="${mustardTint}" stroke-width="2.6" stroke-linecap="round"/>`,
  },
  star: {
    box: [48, 48],
    body: `<path d="${STAR}" fill="${mustard}" ${line()}/>
      <path d="M21.5 15.5 19.8 20" fill="none" stroke="${mustardTint}" stroke-width="2.6" stroke-linecap="round"/>`,
  },
  starEmpty: {
    box: [48, 48],
    body: `<path d="${STAR}" fill="${paperDeep}" ${line()}/>`,
  },
  flame: {
    box: [48, 48],
    body: `<path d="M24.5 42.5c-8.6.2-13.6-5.5-13.4-12.3.2-6.6 5.4-9.4 6.9-15 .5-2 .3-4.5-.5-7.2 5.6 2 10.2 6.8 10.6 13.4 1.7-1.2 2.7-3.3 2.8-5.6 4.4 3.6 7.6 8.6 7.2 14.4-.4 7-5.6 12.2-13.6 12.3Z" fill="${red}" ${line()}/>
      <path d="M24.4 40c-4 0-6.6-2.7-6.4-6.1.2-3.5 3.3-5 4.4-8.3 3.8 2.4 7.6 5.4 7.6 9.2 0 3-2.3 5.2-5.6 5.2Z" fill="${mustard}" ${line(2.4)}/>`,
  },
  speaker: {
    box: [48, 48],
    body: `<path d="M7.5 18.5 16 18.8 26.5 9.5 26.2 38.6 16.2 29.4 7.6 29.6Z" fill="${jade}" ${line()}/>
      <path d="M31.5 18.5c2.6 3.4 2.6 7.6 0 11" fill="none" ${line(3)}/>
      <path d="M36 13.5c5.2 5.8 5.3 15 0 21" fill="none" ${line(3)}/>`,
  },
  gear: {
    box: [48, 48],
    body: `<circle cx="24" cy="24" r="15" fill="none" stroke="${ink}" stroke-width="8" stroke-dasharray="5.6 6.18" transform="rotate(-8 24 24)"/>
      <path d="M24 11.3c7.2 0 12.8 5.6 12.7 12.8 0 7.1-5.7 12.6-12.8 12.6-7.1 0-12.6-5.6-12.6-12.7 0-7.1 5.6-12.7 12.7-12.7Z" fill="${dusk}" ${line()}/>
      <path d="M24 19c2.9 0 5 2.2 5 5s-2.2 5-5 5-5-2.1-5-5 2.2-5 5-5Z" fill="${paper}" ${line(2.6)}/>`,
  },
  lock: {
    box: [48, 48],
    body: `<path d="M16.5 22.5v-6c0-5 3.3-8.3 7.6-8.3s7.5 3.4 7.4 8.4v5.9" fill="none" stroke="${ink}" stroke-width="4.2" stroke-linecap="round"/>
      <path d="M10.5 22.3 37.8 21.6 37.2 40.8 11 41.2Z" fill="${mustard}" ${line()}/>
      <path d="M24 27c1.6 0 2.7 1.1 2.7 2.6 0 1-.6 1.8-1.3 2.2l.8 4.4h-4.4l.8-4.4c-.8-.4-1.3-1.2-1.3-2.2 0-1.5 1.1-2.6 2.7-2.6Z" fill="${ink}"/>`,
  },
  back: {
    box: [48, 48],
    body: `<path d="M27.5 11.5 14.8 24.2 27.8 36.6" fill="none" stroke="${ink}" stroke-width="5.4" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M16.5 24.2h17.2" fill="none" stroke="${ink}" stroke-width="5.4" stroke-linecap="round"/>`,
  },
  pause: {
    box: [48, 48],
    body: `<path d="M13.2 11 21 11.4 20.6 37.2 13 36.8Z" fill="${red}" ${line()}/>
      <path d="M27.2 11.3 35 11 35.2 36.8 27.4 37.2Z" fill="${red}" ${line()}/>`,
  },
  play: {
    box: [48, 48],
    body: `<path d="M15.5 10.5 38 24.2 15.2 37.6Z" fill="${jade}" ${line()}/>`,
  },
  words: {
    box: [48, 48],
    body: `<path d="M8 12.5c5.6-1.6 11-.8 15.8 2.2l.2 25.3c-4.8-3-10.2-3.8-16-2.3Z" fill="${paper}" ${line()}/>
      <path d="M40 12.4c-5.6-1.6-11-.7-16 2.3l0 25.3c5-3 10.4-3.8 16.2-2.3Z" fill="${redTint}" ${line()}/>
      <path d="M12.5 19.5c2.6-.4 5-.1 7 .9M12.5 25c2.6-.4 5-.1 7 .9M12.5 30.5c2.6-.4 5-.1 7 .9" fill="none" stroke="${ink}" stroke-width="2" stroke-linecap="round"/>`,
  },

  // ---------- game-card illustrations (120 x 96) ----------

  cardFalling: {
    box: [120, 96],
    body: `<path d="${FRAME}" fill="${dusk}"/>
      <path d="M6 66c18-5 30 4 50-1s36-8 58.8 0v21.8c-36 2.4-72 2.6-108.8.6Z" fill="${duskTint}" opacity=".55"/>
      <g fill="${mustardTint}">
        <path d="M17 18.5l1.2 2.7 2.8.4-2 2 .5 2.8-2.5-1.4-2.5 1.4.5-2.8-2-2 2.8-.4Z"/>
        <path d="M100 52l.9 2 2.1.3-1.5 1.5.4 2.1-1.9-1-1.9 1 .4-2.1-1.5-1.5 2.1-.3Z"/>
        <circle cx="62" cy="15" r="1.6"/><circle cx="88" cy="22" r="1.3"/><circle cx="20" cy="56" r="1.3"/>
      </g>
      <g fill="none" stroke="${duskTint}" stroke-width="2.6" stroke-linecap="round">
        <path d="M34 9v12M34 26v4"/><path d="M64 26v14"/><path d="M93 12v10"/>
      </g>
      <g transform="rotate(-9 34 44)">
        <path d="M22 31.5 46.4 31 46.8 56 21.6 56.6Z" fill="${paper}" ${line()}/>
        <path d="M27 40.5c4.6-.4 9.4-.5 14 0M34.2 34.5c.2 7.5-2.2 13.5-7.2 18M34.6 42c1.9 4.5 3.9 7.5 6.9 10" fill="none" stroke="${red}" stroke-width="3.4" stroke-linecap="round"/>
      </g>
      <g transform="rotate(7 66 62)">
        <path d="M53.6 49.4 78.4 49.8 78 74.6 53.2 74.2Z" fill="${mustard}" ${line()}/>
        <path d="M65.5 54c.3 7-2.5 13.5-7.5 17.5M65.8 61c2 4.5 4.7 7.5 8.2 9.5" fill="none" stroke="${ink}" stroke-width="3.4" stroke-linecap="round"/>
      </g>
      <g transform="rotate(-4 95 36)">
        <path d="M84 24.6 106.4 24.2 106.8 47.2 83.6 47.6Z" fill="${paper}" ${line()}/>
        <path d="M89.6 31.6 100.6 31.4 100.4 38.8 89.8 39Z" fill="none" stroke="${jade}" stroke-width="3" stroke-linejoin="round"/><path d="M95.1 27v16.6" fill="none" stroke="${jade}" stroke-width="3.4" stroke-linecap="round"/>
      </g>
      <path d="M10 84.5c33-2 67-2.2 100 .2" fill="none" stroke="${red}" stroke-width="3.4" stroke-linecap="round" stroke-dasharray="7 6"/>
      ${frameLine()}`,
  },

  cardStall: {
    box: [120, 96],
    body: `<path d="${FRAME}" fill="${mustardTint}"/>
      <path d="M17 32 18 84M103 32 102 84" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>
      <path d="M10 16.5c33-4 67-4.2 100-.2l4 15.5H6Z" fill="${red}" ${line()}/>
      <path d="M32 15.2 30 32M54 14.4 53 32M76 14.5 77 32M98 15.6 100 32" fill="none" stroke="${paper}" stroke-width="6"/>
      <path d="M6.2 31.8c3.9 6 11.5 6 15.4 0 3.9 6 11.5 6 15.4 0 3.9 6 11.5 6 15.4 0 3.9 6 11.5 6 15.4 0 3.9 6 11.5 6 15.4 0 3.9 6 11.5 6 15.4 0 3.9 6 11.5 6 15.4 0" fill="${red}" ${line()}/>
      <path d="M90 40v5" fill="none" stroke="${ink}" stroke-width="2.4"/>
      <path d="M90 44.5c5.6 0 8.8 3.6 8.8 8.2s-3.2 8.3-8.8 8.3-8.8-3.7-8.8-8.3 3.2-8.2 8.8-8.2Z" fill="${red}" ${line(2.6)}/>
      <path d="M84.5 46.5h11M84.5 59h11" fill="none" stroke="${ink}" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M90 61v6" fill="none" stroke="${mustard}" stroke-width="2.4" stroke-linecap="round"/>
      <g fill="none" stroke="${paper}" stroke-width="3.2" stroke-linecap="round">
        <path d="M44 56c-3-3.5 3-6 0-10s3-6 0-9"/><path d="M54 55c-3-3.5 3-6 0-10s3-6 0-9"/><path d="M64 56c-3-3.5 3-6 0-10s3-6 0-9"/>
      </g>
      <path d="M33.5 59.5c14.4-1 28.8-1 43 0" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>
      <path d="M33 60c.6 9.6 9 15.4 21.4 15.2 12.4-.2 20.8-6 22-15.6Z" fill="${paper}" ${line()}/>
      <path d="M38 64c10 3.2 22 3.4 33.6.2" fill="none" stroke="${jade}" stroke-width="3" stroke-linecap="round"/>
      <path d="M62 58.5 78 42.5M66 59.5 82.5 45" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M10 76.5c33-1.4 67-1.6 100 0l.4 10.6c-33.6 1.8-67 1.8-100.8 0Z" fill="${jade}" ${line()}/>
      ${frameLine()}`,
  },

  cardJourney: {
    box: [120, 96],
    body: `<path d="${FRAME}" fill="${jadeTint}"/>
      <path d="M86 15c5.6 0 9.4 4 9.4 9.2s-3.8 9.3-9.4 9.3-9.4-4-9.4-9.3S80.4 15 86 15Z" fill="${mustard}" ${line(2.6)}/>
      <path d="M6.4 47c10-10 20-17 31-17 9 0 15 10 24 10 10 0 18-12 31-12 9 0 16 6 22.6 11l.4 18H6.2Z" fill="${dusk}" ${line()}/>
      <path d="M31 30.5l6.4 6.4 4-2.6 4.4 3.4" fill="none" stroke="${paper}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M6 58c14-8 30-12 52-8 20 3.6 38 0 56.6-6.4l.6 43.6c-36 2.4-72 2.6-108.4.6Z" fill="${jade}" ${line()}/>
      <path d="M43 87.8c2-8 14-10 26-12.6 12-2.6 15-7.6 8-10.6-6.6-2.8-17-2.6-17-7 0-3.4 7.6-4.6 14-5.2-4 1.6-6.6 2.8-6.4 4.6.4 3.4 12.6 3 20 6.4 10.4 4.6 5.4 13.4-10 17-9.6 2.2-16.6 3.8-17.6 7.6Z" fill="${mustardTint}" ${line(2.6)}/>
      <path d="M22 50.5 22.6 72" fill="none" stroke="${ink}" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M11.5 51.6 31.5 50.2 35.4 54.6 31.6 58.8 12 59.6Z" fill="${red}" ${line(2.6)}/>
      <path d="M16 55.2h10" fill="none" stroke="${paper}" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M100 63c4.6 0 7.4 4.4 7.4 9.2 0 3.8-3 6-7.2 6s-7.4-2.2-7.4-6c0-4.8 2.6-9.2 7.2-9.2Z" fill="${dusk}" ${line(2.6)}/>
      <path d="M100.2 77.8v6" fill="none" stroke="${ink}" stroke-width="2.8" stroke-linecap="round"/>
      ${frameLine()}`,
  },

  // the stall's cash till: receipt, display reading 3.5, keys, open coin drawer
  cardNumbers: {
    box: [120, 96],
    body: `<path d="${FRAME}" fill="${red}"/>
      <path d="M6 9.5c36-3.6 72-3.4 108-.8l.5 12c-36-2.6-72-2.8-108.7.6Z" fill="${redTint}" opacity=".5"/>
      <path d="M6.2 76c36-1.6 72-1.8 108.6-.2l.2 12.2c-36 2.4-72 2.6-108.6.6Z" fill="${paperDeep}" ${line()}/>
      <path d="M45.5 26V9.5l3 2.6 3-2.7 3 2.7 3-2.7 3 2.7 3-2.6V26Z" fill="${paper}" ${line(2.4)}/>
      <path d="M50 16.5h10M50 21h6.5" fill="none" stroke="${ink}" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M39.5 24.5 84.5 24 86.5 43.5 37.5 44Z" fill="${dusk}" ${line()}/>
      <path d="M44.5 29 80 28.6 80.8 39 44 39.4Z" fill="${ink}"/>
      <g fill="none" stroke="${mustard}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M54.5 31.2h5v2.9h-4M59.5 34.1v2.9h-5"/><path d="M74.5 31.2h-5v2.9h5v2.9h-5"/>
      </g>
      <circle cx="64.5" cy="36.8" r="1.3" fill="${mustard}"/>
      <path d="M31 43.5 92 43 99.5 64 23.5 64.6Z" fill="${jade}" ${line()}/>
      <g fill="${paper}" stroke="${ink}" stroke-width="2" stroke-linejoin="round">
        <path d="M37.5 47.6 46 47.5 45.8 53 36.6 53.2Z"/><path d="M50 47.5 58.6 47.4 58.6 53 49.8 53.1Z"/><path d="M62.6 47.4 71.2 47.4 71.6 53 62.8 53Z"/>
        <path d="M35.6 56.2 45.2 56 45 61.4 34.4 61.6Z"/><path d="M49.4 56 58.6 56 58.6 61.4 49.2 61.4Z"/><path d="M62.8 56 71.8 56 72.4 61.4 62.8 61.4Z"/>
      </g>
      <path d="M76 47.4 85 47.4 87.6 61.4 76.8 61.4Z" fill="${mustard}" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>
      <path d="M20 64.4 102.5 63.8 103 79.6 19.6 80Z" fill="${mustard}" ${line()}/>
      <path d="M26 67.6 96.6 67.2 96.8 71 26 71.4Z" fill="${ink}"/>
      <g fill="${mustardTint}" stroke="${ink}" stroke-width="1.8">
        <path d="M34 71.2v-2.4c0-2 6.5-2 6.5 0v2.4Z"/><path d="M44 71.2v-3.6c0-2 6.5-2 6.5 0v3.6Z"/><path d="M54 71.2v-2c0-2 6.5-2 6.5 0v2Z"/>
      </g>
      <path d="M68 71.2 67.6 66 84 65.6 84.4 71.2Z" fill="${jadeTint}" stroke="${ink}" stroke-width="1.8" stroke-linejoin="round"/>
      <path d="M52.5 75.6h17" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>
      ${frameLine()}`,
  },
};

/** Returns the named artwork as an SVG string. `size` is the rendered width in CSS px. */
export function art(name: UiArt, size = 32): string {
  const { box: [w, h], body } = ICONS[name];
  const height = Math.round((size * h) / w);
  return `<svg class="art art-${name}" viewBox="0 0 ${w} ${h}" width="${size}" height="${height}" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
}
