// Stall artwork: food and drink keyed by Word.stall.icon, and the customers.
// Same paper-cut street-market look as src/art/ui.ts: flat shapes, thick ink outline
// with round joins, slightly wobbly hand-cut silhouettes, the shared palette and its tints.
// Food is drawn in a 64 x 64 box, customers in a 100 x 100 box.

import { PALETTE } from './ui';
import { mulberry32 } from '../core/rng';

const { paper, ink, red, mustard, jade, dusk, paperDeep, redTint, mustardTint, jadeTint, duskTint } = PALETTE;

type Pt = [number, number];
const f = (n: number) => String(Math.round(n * 10) / 10);

/** Outline attributes shared by every shape. */
const L = (w = 3) => `stroke="${ink}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
/** A filled, outlined shape. */
const P = (d: string, fill: string, w = 3) => `<path d="${d}" fill="${fill}" ${L(w)}/>`;
/** An unfilled stroke. */
const S = (d: string, color: string = ink, w = 2) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
/** A flat fill with no outline (highlights, sauce, shading). */
const F = (d: string, fill: string, opacity = 1) => `<path d="${d}" fill="${fill}"${opacity < 1 ? ` opacity="${opacity}"` : ''}/>`;
/** A coloured strand with an ink edge either side (noodles, chopsticks, straws). */
const strand = (d: string, color: string, w = 3) => S(d, ink, w + 2.8) + S(d, color, w);

/** Smooth closed (or open) curve through the points (Catmull-Rom as cubic Béziers). */
function smooth(pts: Pt[], closed = true): string {
  const n = pts.length;
  const at = (i: number): Pt => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} `
      + `${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return closed ? `${d}Z` : d;
}

/** A slightly wobbly hand-cut ellipse. */
function blob(cx: number, cy: number, rx: number, ry: number, seed = 0, j = 0.035, n = 12): string {
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const k = 1 + j * Math.sin(i * 2.3 + seed * 1.7);
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return smooth(pts);
}
const E = (cx: number, cy: number, rx: number, ry: number, fill: string, w = 3, seed = 0) => P(blob(cx, cy, rx, ry, seed), fill, w);
/** A scalloped round edge (mooncake), `n` bumps. */
function scallop(cx: number, cy: number, r: number, n: number): string {
  const pts: Pt[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2;
    const k = i % 2 === 0 ? 1 : 0.9;
    pts.push([cx + Math.cos(a) * r * k, cy + Math.sin(a) * r * k]);
  }
  return smooth(pts);
}

/** One crescent dumpling with a pleated top edge, centred on (cx, cy). */
function dumpling(cx: number, cy: number, fill: string): string {
  const n = 6, rx = 13.4, ry = 11, by = cy + 4;
  const at = (deg: number, k = 1): Pt => [cx + Math.cos((deg * Math.PI) / 180) * rx * k, by + Math.sin((deg * Math.PI) / 180) * ry * k];
  let d = `M${f(cx - rx)} ${f(by)}`;
  let folds = '';
  for (let i = 1; i <= n; i++) {
    const a0 = 180 + ((i - 1) * 180) / n, a1 = 180 + (i * 180) / n;
    const c = at((a0 + a1) / 2, 1.13), p = at(a1);
    d += `Q${f(c[0])} ${f(c[1])} ${f(p[0])} ${f(p[1])}`;
    if (i < n) { const q = at(a1, 0.7); folds += `M${f(p[0])} ${f(p[1])}L${f(q[0])} ${f(q[1])}`; }
  }
  d += `C${f(cx + 9)} ${f(by + 6.4)} ${f(cx - 9)} ${f(by + 6.4)} ${f(cx - rx)} ${f(by)}Z`;
  return P(d, fill, 2.6) + S(folds, ink, 1.5) + S(`M${f(cx - 8)} ${f(by + 2.2)}c4.6 1.4 11 1.4 16 0`, paper, 1.8);
}

const dot = (cx: number, cy: number, r: number, fill: string = ink) => `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="${fill}"/>`;

/** Rising steam: soft wavy strokes, one per x. */
const steam = (xs: number[], top = 4, len = 14) =>
  xs.map((x, i) => S(`M${x} ${top + len + (i % 2) * 2}c-3.2-2.6 3.2-4.4 0-7s3.2-4.4 0-7`, duskTint, 2.6)).join('');

// ---------- containers ----------

/** A rice bowl seen from the front: foot, the opening (filled with `top`), `inside`, then the body and its band. */
function bowl(body: string, top: string, inside: string, band: string): string {
  return P('M23.5 51 40.5 51 42 58.6 22 58.6Z', body)
    + P(blob(32, 33, 25.6, 6.2, 2, 0.012, 14), top)
    + inside
    + P('M6.4 33.4C7.6 47 18 55.8 32 55.6 46 55.4 56.4 47 57.6 33.2 50 38.8 14.4 39 6.4 33.4Z', body)
    + band
    + S('M12.5 39.5c1.6 4.4 4.6 7.8 8.4 10', paper, 2.4);
}

/** An oval plate; food goes in `on` and sits over it. */
function plate(rim: string, well: string, on: string, cy = 46, rx = 29, ry = 10): string {
  return P(`M${32 - rx * 0.62} ${cy + ry * 0.7}C${32 - rx * 0.4} ${cy + ry + 3.4} ${32 + rx * 0.4} ${cy + ry + 3.4} ${32 + rx * 0.62} ${cy + ry * 0.7}Z`, rim, 2.6)
    + E(32, cy, rx, ry, rim, 3, 4)
    + P(blob(32, cy - 0.6, rx * 0.76, ry * 0.66, 1, 0.02), well, 1.8)
    + on;
}

/** A tall drinking glass (front view) with liquid up to `level`. */
function glass(liquid: string, level: number, x0 = 17, x1 = 47, top = 14, bottom = 57): string {
  const inset = 3;
  const lx0 = x0 + inset + ((level - top) / (bottom - top)) * 1.5;
  const lx1 = x1 - inset - ((level - top) / (bottom - top)) * 1.5;
  return P(`M${x0} ${top}L${x1} ${top} ${x1 - 3} ${bottom}C${x1 - 8} ${bottom + 1.6} ${x0 + 8} ${bottom + 1.6} ${x0 + 3} ${bottom}Z`, '#fdfbf6')
    + P(`M${f(lx0)} ${level}C${f(lx0 + 6)} ${level + 1.6} ${f(lx1 - 6)} ${level + 1.6} ${f(lx1)} ${level}L${x1 - 5.6} ${bottom - 2.4}C${x1 - 10} ${bottom - 1} ${x0 + 10} ${bottom - 1} ${x0 + 5.6} ${bottom - 2.4}Z`, liquid, 2)
    + S(`M${x0 + 4} ${top + 5}l1.6 ${Math.min(22, bottom - top - 12)}`, paper, 2.6)
    + P(`M${x0} ${top}L${x1} ${top} ${x1 - 3} ${bottom}C${x1 - 8} ${bottom + 1.6} ${x0 + 8} ${bottom + 1.6} ${x0 + 3} ${bottom}Z`, 'none');
}

// ---------- the dishes ----------

const FOOD: Record<string, string> = {
  // 面 — a bowl of noodles lifted on chopsticks
  noodles: steam([12, 19])
    + bowl(red, mustard,
      strand('M13 33.5c2.4-2 4.4 1.6 6.8 0s4.4 1.6 6.8 0 4.4 1.6 6.8 0 4.4 1.6 6.8 0 4.4 1.6 6.8 0', mustardTint, 2.4)
      + E(18.5, 30.5, 2.3, 1.5, jade, 1.6) + E(46, 30, 2.3, 1.5, jade, 1.6) + E(50, 34.5, 2.1, 1.4, jade, 1.6),
      S('M9.5 41.5C20 48.5 44 48.5 54.5 41.5', paper, 3) + S('M17 44.6v3.6M25 46.4v3.4M32 47v3.4M39 46.4v3.4M47 44.6v3.6', paper, 2.2))
    + strand('M30.5 16c-1.8 3.4 1.8 6 0 9s1.8 5.4 0 8', mustardTint, 2.6)
    + strand('M35 15.6c-1.8 3.4 1.8 6 0 9.2s1.8 5.4 0 8.4', mustardTint, 2.6)
    + strand('M39.4 16.4c-1.8 3.4 1.8 6 0 9s1.8 5 0 7.6', mustardTint, 2.6)
    + strand('M24 15.4 58.6 4.6', paperDeep, 2.6) + strand('M24.6 19.6 59.4 11.6', paperDeep, 2.6),

  // 牛肉面 — beef noodle soup: red broth, beef slices, greens, resting chopsticks
  beef_noodles: steam([22, 30, 38], 1, 13)
    + bowl(dusk, redTint,
      strand('M12 34c2.4-1.8 4.4 1.4 6.8 0s4.4 1.4 6.8 0', mustardTint, 2.2)
      + strand('M38 35c2.4-1.8 4.4 1.4 6.8 0s4.4 1.4 6.8 0', mustardTint, 2.2)
      + P('M16 29.5c3.4-3 9.6-3.4 13.4-.6-.6 2.6-3 4.2-6.6 4.4-3.6.2-6-1.4-6.8-3.8Z', red, 2.2)
      + S('M19 29.4c2.6-.8 5.2-.8 7.6 0', paperDeep, 1.4)
      + P('M28.4 31.6c3.6-2.8 9.8-2.8 13.4.2-1 2.6-3.6 4-7 4s-5.8-1.6-6.4-4.2Z', red, 2.2)
      + S('M31.2 31.6c2.6-.6 5.4-.6 7.8.2', paperDeep, 1.4)
      + P('M42.6 27.6c3.4-1.6 7.6-.4 9.4 2.4-2.4 1.8-6.2 2-8.6.6-1-.8-1.2-1.8-.8-3Z', jade, 2)
      + E(22, 35.2, 1.8, 1.2, jade, 1.4) + E(45, 35.6, 1.8, 1.2, jade, 1.4),
      S('M9.5 41.5C20 48.5 44 48.5 54.5 41.5', paper, 3)
      + S('M14 43.6l3 3 3-3 3 3 3-3 3 3 3-3 3 3 3-3 3 3 3-3 3 3 3-3', paper, 1.8))
    + strand('M6 26.4 60 20.6', paperDeep, 2.4),

  // 馄饨 — wonton soup with a porcelain spoon
  wontons: steam([16, 24], 2, 12)
    + bowl(jade, mustardTint,
      P('M14 33.4c-1-3.6 2-6.6 5.4-6 1.6-2.6 6-2.2 6.8.8 3 .4 4 4 1.8 5.8-3.6 2-10.6 1.6-14-.6Z', paper, 2.2)
      + S('M17 31.2c2 1.2 5.4 1.4 7.6.2', ink, 1.4)
      + P('M29 35.4c-.8-3.4 2-6 5.2-5.2 1.8-2.2 5.6-1.6 6.2 1.2 2.8.6 3.4 3.8 1.2 5.2-3.4 1.6-9.6 1.2-12.6-1.2Z', paper, 2.2)
      + S('M31.6 33.4c2 1 4.8 1.2 7 .2', ink, 1.4)
      + E(25, 37, 1.6, 1.1, jade, 1.4) + E(44, 30.4, 1.6, 1.1, jade, 1.4),
      S('M9.5 41.5C20 48.5 44 48.5 54.5 41.5', paper, 3) + dot(20, 46.6, 1.6, paper) + dot(32, 48.6, 1.6, paper) + dot(44, 46.6, 1.6, paper))
    + P('M42 33.6c2.8-2.6 8.4-3.2 11.2-.4 1.6 1.6.6 4.4-2.2 5.4l8.4-14.8c.8-1.4 2.8-.6 2.2.8L54.6 39.8c-3.4 2-9.6 1.8-12.2-.6-1.6-1.6-1.8-3.8-.4-5.6Z', paper, 2.4)
    + S('M44.8 34.6c2 1.2 4.8 1.2 6.8 0', dusk, 2),

  // 汤 — tomato and egg soup with a ladle
  soup: steam([18, 26, 34, 42], 1, 13)
    + bowl(mustard, redTint,
      P('M14 31.6c1.2-2.8 5.6-3.4 8-1 .6 2-1.2 3.4-4 3.6-2.6.2-4-.8-4-2.6Z', red, 1.8)
      + P('M27.6 34.6c1-2.6 5.4-3.2 7.8-.8.4 2-1.4 3.2-4 3.4-2.4 0-3.8-1-3.8-2.6Z', red, 1.8)
      + S('M22 30c2-1.2 3.8 1 6 0s3.6-1.4 5 0M36 30.6c1.6-1 3.4 1 5.2 0', paper, 2.2)
      + E(40.6, 34.4, 2, 1.3, jade, 1.4) + E(23.4, 36, 1.8, 1.2, jade, 1.4),
      S('M9.5 41.5C20 48.5 44 48.5 54.5 41.5', red, 3) + S('M13 44.4C22 50 42 50 51 44.4', paper, 1.8))
    + P('M44.6 31.6c1.6-1.6 4.8-1.8 6.4-.2l7-13.4c.6-1.2 2.4-.6 2 .8L54 33.6c-2 1.6-6 1.8-8.4.4-1.2-.6-1.6-1.6-1-2.4Z', dusk, 2.4),

  // 米饭 — a heaped bowl of white rice with chopsticks
  rice_bowl: bowl(paper, paper,
    P('M9.6 33.4C10 24 18 16.4 32 16.2 46 16 54 24 54.4 33.2 46 37.6 18 37.8 9.6 33.4Z', paper, 2.6)
    + S('M18 25.4l2 .8M25 21l2 .6M33.6 20l1.8.8M41.2 22.4l2 .6M23 29.6l2 .4M30.6 26.2l2 .6M38.6 28.2l2 .4M46 28.6l1.8.8M15 31l1.6.6', duskTint, 1.8),
    S('M9.6 41.6C20 48.4 44 48.4 54.4 41.6', dusk, 3)
    + S('M15 46.6c2-2.2 4-2.2 6 0s4 2.2 6 0 4-2.2 6 0 4 2.2 6 0 4-2.2 6 0', dusk, 2))
    + strand('M38 16.6 58.6 4.2', red, 2.4) + strand('M41 18.6 60.4 9.4', red, 2.4),

  // 粥 — rice porridge with toppings and a spoon standing in it
  congee: bowl(paperDeep, paper,
    S('M14 32.6c4 1.6 8-1.2 12 .4s8 1.8 12-.2 8-1.4 12 .4', paperDeep, 2.4)
    + E(22, 30.8, 2, 1.3, jade, 1.4) + E(27.4, 33.6, 1.8, 1.2, jade, 1.4) + E(39.4, 30.6, 1.9, 1.3, jade, 1.4)
    + dot(31.6, 30.2, 1.5, red) + dot(44, 33.4, 1.4, red) + dot(18, 34.2, 1.3, red)
    + P('M34.6 31.6c1.6-2 5.4-2.4 7.4-.6 1 1.2.2 2.4-2 2.8-2.4.4-4.6-.2-5.4-2.2Z', mustard, 1.6),
    S('M9.6 41.6C20 48.4 44 48.4 54.4 41.6', jade, 3) + S('M16 46l4 3 4-3 4 3 4-3 4 3 4-3 4 3 4-3', jade, 1.8))
    + P('M46.4 30.6 51.2 9.2c.4-1.6 2.6-1.2 2.4.4L50.6 31.4c-.6 1.6-3.4 1.2-4.2-.8Z', paper, 2.2)
    + P('M43.8 33.2c-.2-2.4 2.4-4.2 5.2-3.8 2.8.4 4.6 2.6 3.8 4.8-1.6 1.2-7.4 1.2-9-1Z', paper, 2.2),

  // 饺子 — a plate of plump dumplings and a dish of vinegar
  dumplings: plate(duskTint, paper,
    dumpling(17.6, 40.4, paperDeep) + dumpling(46.4, 40.4, paperDeep) + dumpling(32, 46.6, paper), 45)
    + E(50.6, 18.6, 9.4, 4.4, paper, 2.6, 2) + P(blob(50.6, 18, 6.6, 2.6, 1), red, 1.8)
    + S('M46.6 17.2c1.6-.6 3-.6 4.4 0', redTint, 1.4),

  // 炒饭 — egg fried rice heaped on a plate with a spoon
  fried_rice: plate(red, paper,
    P('M9.6 44.2C10.4 34 19 26 32 25.8 45 25.6 53.6 33.6 54.4 44 46 48.6 18 48.8 9.6 44.2Z', mustardTint, 2.6)
    + E(20, 36, 2, 1.6, jade, 1.6) + E(36, 31, 2, 1.6, jade, 1.6) + E(44, 40, 2, 1.6, jade, 1.6) + E(28, 42.4, 2, 1.6, jade, 1.6)
    + P('M25.6 33.2h3.2v3.2h-3.2Z', red, 1.4) + P('M40.6 35.4h3.2v3.2h-3.2Z', red, 1.4) + P('M15.6 41h3v3h-3Z', red, 1.4)
    + P('M30 36.6c1.4-1.6 4.4-1.6 5.6.2-.8 1.6-4.4 1.8-5.6-.2Z', mustard, 1.4) + P('M45.6 30c1.4-1.4 3.8-1.2 4.6.4-1 1.4-3.8 1.4-4.6-.4Z', mustard, 1.4)
    + S('M18 30.6l1.6-.6M27 28.4l1.6.2M47.6 36.8l1.4.8M23 39.4l1.4.6', paperDeep, 1.6),
    46)
    + P('M38.4 27.2c1.6-2.8 6-3.4 8-1.2 1.4 1.4.6 3.6-1.6 4.6l9.6-17.8c.6-1.2 2.6-.4 2 .8L46 32.2c-2.6 1.4-6.6.8-7.6-1.6-.4-1.2-.4-2.4 0-3.4Z', paper, 2.4),

  // 炒面 — fried noodles tangled on a plate, chopsticks lifting some
  fried_noodles: plate(jade, paper,
    P('M10 44.4C10 36 19 29.6 32 29.4 45 29.2 54 35.6 54 44 46 48.8 18 49 10 44.4Z', mustard, 2.6)
    + strand('M13 42c3-6 7 4 10-2s7 4 10-2 7 4 10-2 5 3 7 1', mustardTint, 2.2)
    + strand('M15 37.4c3-5 6 3.4 9-1.6s6 3.4 9-1.6 6 3.4 9-1.6', mustardTint, 2.2)
    + strand('M21 32.6c2.6-3.4 5.4 2.4 8-1s5.4 2.4 8-1', mustardTint, 2.2)
    + P('M21 44.6c2.6-2.6 7.4-2.6 9.6 0-2.4 2-7.2 2-9.6 0Z', jade, 1.6) + P('M38.6 37c2.4-2.4 6.8-2 8.6.6-2.4 1.8-6.6 1.6-8.6-.6Z', jade, 1.6)
    + strand('M28 37.6l5-2.6', red, 1.8) + strand('M44 42.4l4.6.4', red, 1.8),
    46)
    + strand('M27.6 30c-1.4 4 1.4 6.6 0 10', mustardTint, 2.2) + strand('M32.6 29c-1.4 4 1.4 6.6 0 10', mustardTint, 2.2)
    + strand('M22 28.6 55.6 6.4', paperDeep, 2.4) + strand('M24 32 58.6 12.6', paperDeep, 2.4),

  // 鱼 — sweet-and-sour fish, cut into pieces and dressed on a long platter (a dish, not a creature)
  fish_plate: plate(duskTint, paper,
    F(blob(31, 43.4, 22, 5.6, 3), redTint)
    + P('M7.6 41C7.4 35.4 11 31.8 16.6 31.4l1 15.2C11.4 46.6 7.8 44.8 7.6 41Z', mustardTint, 2.6)
    + P('M19.6 31.2 30.2 30.6l.4 16.2-10.4-.2Z', mustardTint, 2.6)
    + P('M32.4 30.6c4.4.2 8.6 1.8 12 4.4l.2 9.2c-3.6 2-7.8 2.8-11.8 2.8Z', mustardTint, 2.6)
    + P('M44.2 36.2c4.4-3.6 9.4-6.4 13.6-7.4-2.2 5.2-2.2 12.4 0 18-4.2-.8-9.4-3.4-13.6-6.6Z', mustard, 2.6)
    + S('M48.6 36.4l6.6-3.8M48.6 40.2l7.4-.2M48.6 43.4l6.6 2.4', ink, 1.4)
    + S('M10.6 36.6l3.4 3M22 34l4.2 4.2M22 39.6l4.2 4.2M35 34l4.2 4.2M35 39.6l4.2 4.2', mustard, 2)
    + S('M10 33.4c4-3.4 9-3 12.6.4M21 31.8c4.4-2.8 9.6-2.8 14 0M31.6 32.6c4.4-2.4 9.8-1.2 13 1.6', red, 2.6)
    + strand('M13.6 31.6c3-3.4 7-4.6 10.6-3.4', jade, 1.6) + strand('M27.6 29.6c3.4-2.4 7.4-2.6 10.6-.6', jade, 1.6)
    + strand('M20 30.2c2.6-2.6 6.2-3.2 9-1.8', paper, 1.6),
    41, 30, 11),

  // 烤鸭 — sliced roast duck fanned on a plate, a drumstick, pancakes and spring onion (a dish, not a bird)
  roast_duck: plate(red, paper,
    [-60, -30, 0, 30, 60].map(a => `<g transform="rotate(${a} 36 48)">`
      + P('M36 48 28.6 22.4C32 18.8 40 18.8 43.4 22.4Z', paperDeep, 2.4)
      + P('M28.8 23.4C32 18.4 40 18.4 43.2 23.4L42 28.2C38.2 26.4 33.8 26.4 30 28.2Z', red, 2.2)
      + S('M31.4 22.2c1.6-1 3.4-1.4 5-1.2', mustardTint, 1.6) + '</g>').join('')
    + `<g transform="rotate(-24 16 44)">`
    + P(blob(13.4, 44, 9.6, 7, 2), red, 2.6)
    + S('M8.4 41.4c1.4-2 3.6-3 6-3', mustardTint, 1.8)
    + P('M22 42.6h7.4v3.4H22Z', paper, 2)
    + E(31, 42.2, 2.4, 2.2, paper, 2) + E(31, 46.6, 2.4, 2.2, paper, 2)
    + '</g>'
    + strand('M47 52.6 57.6 44', jade, 2.2) + strand('M50.6 54.2 60 47.6', jade, 2.2),
    46, 30, 10.6)
    + E(53, 17.6, 8.6, 3.6, paper, 2.4, 3) + E(53, 14.4, 8.6, 3.6, paper, 2.4, 5),

  // 茶 — a teapot and a little cup of green tea
  tea: P('M8 38.6C4.6 36 3 31.4 3.8 27.8 7 29.6 9.4 32 11 34.8Z', jade, 2.6)
    + strand('M37.6 33.6c6.2-1.4 7.6 9.6-.2 10.8', jade, 2.8)
    + P(smooth([[25, 21.6], [36, 25], [40.4, 36], [36.6, 47.6], [25, 50.6], [13.4, 47.6], [9.6, 36], [14, 25]]), jade, 3)
    + P('M15.6 26.4C18 21.8 32 21.8 34.4 26.4 30 28.4 20 28.4 15.6 26.4Z', jadeTint, 2.4)
    + E(25, 20.6, 3, 2.2, jadeTint, 2.2)
    + S('M12.6 38c4 2.6 20.8 2.6 24.8 0', paper, 2.4)
    + S('M14.4 31.6c-.8 3-.6 5.4.4 7.4', jadeTint, 2.2)
    + steam([47, 54], 8, 13)
    + P('M38.6 41.6 60 41.6C59.4 51 55 57.6 49.4 57.6S39.2 51 38.6 41.6Z', paper, 2.6)
    + E(49.3, 41.6, 10.7, 2.8, jadeTint, 2.4, 1)
    + S('M41 47.4c4.6 2 12 2 16.6 0', jade, 2.2)
    + P('M46 41.4c1.6-1.6 4-1.6 5.4 0-1.6 1.2-3.8 1.2-5.4 0Z', jade, 1.4),

  // 红茶 — black ("red") tea in a glass mug with a tea-bag tag
  black_tea: strand('M45 22.6c8.4-.8 9.6 17.4 0 17.6', paper, 3)
    + glass(red, 22, 14, 47, 14, 57)
    + S('M26.6 14c0 6 2.6 11 1.8 16', ink, 1.6)
    + P('M22.4 28.6h9.6v9.2h-9.6Z', mustardTint, 2.2)
    + S('M24.6 33.2h5', ink, 1.6)
    + steam([24, 34], 0, 11),

  // 豆浆 — soy milk in a sealed takeaway cup with a straw, soybeans beside it
  soy_milk: strand('M33 18 40.6 2.6', red, 2.6)
    + P('M15.6 17.6 46.4 17.6 42.6 58.4C38 60 24 60 19.4 58.4Z', '#fdfbf6', 3)
    + P('M17.6 24.6 44.4 24.6 42.6 56.6C38 58 24 58 19.4 56.6Z', paperDeep, 2)
    + S('M19.6 32.6c6 1.4 16.8 1.4 22.8 0', mustardTint, 2.4)
    + P('M24.6 38.6c2.6-3 7.4-3 10 0 .4 4-2 6.6-5 6.6s-5.4-2.6-5-6.6Z', mustard, 2)
    + S('M29.6 37v-2.6', jade, 2)
    + P('M14 14.4 48 14.4 47 19.6 15 19.6Z', mustardTint, 2.4)
    + E(53, 51, 4.6, 3.8, mustardTint, 2.2, 1) + S('M51 50.6c1.2.6 2.4.6 3.6 0', mustard, 1.4)
    + E(55.4, 43, 4.2, 3.4, mustardTint, 2.2, 3) + S('M53.6 42.8c1 .6 2.2.6 3.4 0', mustard, 1.4)
    + E(8.6, 52.4, 4, 3.4, mustardTint, 2.2, 5),

  // 牛奶 — a glass of milk and a milk carton
  milk: P('M33.4 20.4 37.6 12.4H54.6L58.8 20.4V58H33.4Z', duskTint, 2.8)
    + P('M37.6 12.4 41.2 6H51.4L54.6 12.4Z', paper, 2.4)
    + P('M37 28.4h18.4v16.2H37Z', paper, 2.2)
    + P('M40.4 40.4c1.6-4.4 3.4-6.6 5.8-6.6s4.2 2.2 5.8 6.6Z', jadeTint, 1.6)
    + S('M33.4 20.4h25.4', ink, 2.4)
    + glass(paper, 24, 6, 32, 22, 58)
    + S('M10.4 31.6c3 1.4 7 1.4 10 0', paperDeep, 2),

  // 果汁 — orange juice with a slice on the rim and a straw
  juice: strand('M35.6 22 45 3', jade, 2.6)
    + glass(mustard, 22, 14, 46, 16, 58)
    + E(23, 34, 2.4, 2, mustardTint, 1.4) + E(31, 44, 2, 1.6, mustardTint, 1.4) + E(36, 33, 1.6, 1.4, mustardTint, 1.4)
    + `<g transform="rotate(-18 44 16)">`
    + P('M33.6 16A10.4 10.4 0 0 1 54.4 16Z', mustard, 2.6)
    + P('M37 16A7 7 0 0 1 51 16Z', mustardTint, 1.6)
    + S('M44 16V9.2M44 16 39.4 11M44 16 48.6 11', mustard, 1.6) + '</g>',

  // 咖啡 — a cup of coffee on a saucer
  coffee: steam([22, 30, 38], 2, 12)
    + E(30, 55, 25, 5, paperDeep, 2.8, 2)
    + strand('M47.4 32c9.6-1.6 10.6 13.6.4 13.8', red, 3)
    + P('M10.6 27.6 49.4 27.6C49 44.6 42 54.6 30 54.6S11 44.6 10.6 27.6Z', red, 3)
    + E(30, 27.6, 19.4, 4.4, ink, 2.6, 3)
    + P('M20.6 27.4c2.4-2.4 6.4-2.6 9.4-.8 2.8-1.6 7-1.4 9.4.8-2.8 2-6.4 2.6-9.4 1.2-3 1.4-6.8.8-9.4-1.2Z', mustardTint, 1.4)
    + S('M14.6 35.6c1.4 6.4 4.6 11.2 9.2 13.4', paper, 2.6),

  // 可乐 — a contour bottle of cola
  cola: P('M27.4 3.6h9.2v4.2h-9.2Z', red, 2.4)
    + P('M27.6 7.8h8.8c0 5.4 4.8 8.6 4.8 15.2 0 5.6-3 7.6-3 12.6s4 7.6 4 13.2c0 6.2-2.6 9.6-10.2 9.6s-10.2-3.4-10.2-9.6c0-5.6 4-8.2 4-13.2S22.8 28.6 22.8 23c0-6.6 4.8-9.8 4.8-15.2Z', ink, 2.8)
    + P('M22.6 29.4c6-1.4 12.8-1.4 18.8 0l.8 11.4c-6.6 1.4-13.8 1.4-20.4 0Z', mustard, 2.4)
    + P('M32 30.8l1.7 3.4 3.7.5-2.7 2.6.7 3.7-3.4-1.8-3.4 1.8.7-3.7-2.7-2.6 3.7-.5Z', paper, 1.4)
    + S('M26 14.8c-1.4 2.4-1.8 4.6-1.6 6.8M24.6 46c0 3.4.8 6 2.6 8', duskTint, 2.2)
    + dot(45, 21, 1.6, duskTint) + dot(49, 14, 1.2, duskTint),

  // 啤酒 — a green bottle of beer and a foaming glass
  beer: P('M15.6 3.4h7.6v4h-7.6Z', red, 2.2)
    + P('M15.8 7.4h7.4V18c0 3.6 5.6 6 5.6 11.4V56c0 1.6-1.2 2.4-2.6 2.4H12.8c-1.4 0-2.6-.8-2.6-2.4V29.4c0-5.4 5.6-7.8 5.6-11.4Z', jade, 2.8)
    + P('M10.2 34.6H28.8V47H10.2Z', mustardTint, 2.2)
    + E(19.5, 40.8, 4, 3.2, red, 1.6)
    + S('M13.4 30.6c0 8 .2 16 .4 24', jadeTint, 2.2)
    + strand('M54.4 33c6.4-.4 7 13.4 0 13.6', paper, 2.8)
    + glass(mustard, 28, 32, 56, 26, 58)
    + P('M30.4 28.6c-1.4-4.4 2.4-7.4 5.6-5.6 1.2-3.2 6-3.6 7.6-.6 2.4-2.6 7.6-1.6 7.8 2 3.2-.2 5.4 3.2 3.4 5.6-1.6 2-4.2 1-4.6-.4-1.6 2-4.6 2.4-6.4.8-1.8 1.6-5 1.8-6.8.2-2 1.2-5.4.4-6.6-2Z', paper, 2.4)
    + dot(38, 42, 1.2, mustardTint) + dot(46, 36, 1, mustardTint) + dot(42, 50, 1.2, mustardTint),

  // 水 — a bottle of water
  water_bottle: P('M26 3.6h12v6.4H26Z', dusk, 2.4)
    + S('M28 5.4v3M31 5.4v3M34 5.4v3M37 5.4v3', duskTint, 1.2)
    + P('M27 10h10c0 3.4 7.4 4.8 7.4 11.4V55c0 2-1.4 3.4-3.4 3.4H23c-2 0-3.4-1.4-3.4-3.4V21.4C19.6 14.8 27 13.4 27 10Z', '#eef4f8', 2.8)
    + P('M21.6 26.6H42.4V58H23c-.8 0-1.4-.6-1.4-1.4Z', duskTint, 0)
    + F('M21.6 26.4c6 1.6 14.8 1.6 20.8 0V57c0 .8-.6 1.4-1.4 1.4H23c-.8 0-1.4-.6-1.4-1.4Z', jadeTint, 0.7)
    + P('M19.6 32.6H44.4V45H19.6Z', paper, 2.2)
    + S('M23 39.6c2.4-2.4 4.4 1.6 6.6 0s4.2-2.4 6.6 0 3.6 1.8 5 .6', dusk, 2.2)
    + S('M19.6 21.6c6.6 1.6 18.2 1.6 24.8 0M19.6 50.4c6.6 1.4 18.2 1.4 24.8 0', ink, 1.6)
    + P('M27 10h10c0 3.4 7.4 4.8 7.4 11.4V55c0 2-1.4 3.4-3.4 3.4H23c-2 0-3.4-1.4-3.4-3.4V21.4C19.6 14.8 27 13.4 27 10Z', 'none', 2.8)
    + S('M23.4 24v4M23.4 48v6', paper, 2.4),

  // 酸奶 — a squat yogurt jar with a paper top tied with string, and a straw
  yogurt: strand('M38 16 45.6 2.4', red, 2.4)
    + P('M17.4 21.4C14.4 27 12.4 35 12.8 44.4 13.2 53.6 20 58.4 32 58.4S50.8 53.6 51.2 44.4C51.6 35 49.6 27 46.6 21.4Z', paper, 3)
    + P('M15.4 13.6C22 10.4 42 10.4 48.6 13.6L46.6 22.4C38 25 26 25 17.4 22.4Z', dusk, 2.6)
    + S('M16.8 20.2c9.6 2.6 20.8 2.6 30.4 0', red, 2.4)
    + S('M30 21.6l-2.2 6.4M33 21.8l2.6 6', red, 2)
    + P('M20.6 34.2C25 31.8 39 31.8 43.4 34.2V45.4C39 48 25 48 20.6 45.4Z', duskTint, 2)
    + P('M32 35.6c1.8 2.4 4.2 2.6 5.4 4.4-1.2 1.8-3.6 2-5.4 4.4-1.8-2.4-4.2-2.6-5.4-4.4 1.2-1.8 3.6-2 5.4-4.4Z', paper, 1.6)
    + S('M16.4 30c-1.2 4.4-1.6 9-1 13.6', paperDeep, 2.4),

  // 包子 — a steamed bun on a bamboo steamer
  steamed_bun: steam([22, 42], 0, 12)
    + P('M6 44.4h52l-2 12.6H8Z', mustard, 2.8)
    + S('M7.6 50.4h48.8', ink, 1.8)
    + S('M14 44.6v12M24 44.6v12M34 44.6v12M44 44.6v12M53 44.6v12', mustardTint, 1.6)
    + P('M8.6 44.4C7.6 33.6 17.8 21.6 32 20.4 46.2 21.6 56.4 33.6 55.4 44.4 47 47.6 17 47.6 8.6 44.4Z', paper, 3)
    + S('M32 21.4c-.4 3.2-2.6 5-5.4 5.4M32 21.4c1.2 3 1.4 5.4 4.8 6.6M32 21.4c-3 1.8-6 1.8-8.6 1M32 21.4c2.8 1.6 5.8 1.6 8.4.6', ink, 1.8)
    + S('M14.6 37c1-4.4 3.4-8 6.6-10.6', paperDeep, 2.6),

  // 鸡蛋 — a whole egg and a halved boiled egg
  egg: P(smooth([[22, 8], [32, 18], [35.4, 33], [30, 46.4], [21, 49.6], [11.4, 45.6], [7.4, 33], [11, 18]]), paperDeep, 3)
    + S('M13.4 22.6c1.8-4.6 4.4-7.6 7-8.6', paper, 2.6)
    + E(42.6, 45.4, 17.8, 13.4, paper, 3, 1)
    + E(42.6, 45.4, 8.6, 7, mustard, 2.4, 2)
    + S('M38.4 42c1.4-1.8 3.2-2.6 5-2.6', mustardTint, 2),

  // 苹果 — a red apple with a leaf
  apple: P('M32 18.4C38 13.4 52.6 13.6 55 28.6 57.4 44 46 58.6 38 58 35.4 57.8 33.6 56.6 32 56.6 30.4 56.6 28.6 57.8 26 58 18 58.6 6.6 44 9 28.6 11.4 13.6 26 13.4 32 18.4Z', red, 3)
    + strand('M32 18.4C32 13 33.6 9 36.4 5.6', mustard, 2.2)
    + P('M34.4 11.4c3.4-5 10.6-6.4 15.4-3.8-2.8 5-9.8 6.8-15.4 3.8Z', jade, 2.4)
    + S('M37 10.4c3.6-1.2 6.8-1.6 9.6-1.4', jadeTint, 1.4)
    + S('M15.6 27.6c1.4-4.4 4.6-7 8.4-8', redTint, 2.8),

  // 橙子 — an orange and a cut half showing its segments
  orange: E(24.6, 30, 17.6, 17.4, mustard, 3, 2)
    + dot(17, 24, .9, ink) + dot(28, 21, .9, ink) + dot(20, 36, .9, ink) + dot(32, 32, .9, ink) + dot(25, 42, .9, ink)
    + P('M24.8 12.8c.4-2.4 1.6-4 3.2-5', 'none', 2.2)
    + P('M27 11.6c3.2-4.2 9-5 12.6-2.4-3 4.2-8.8 4.8-12.6 2.4Z', jade, 2.2)
    + S('M14.4 24.6c1.4-4.4 4.2-7.6 7.8-9', mustardTint, 2.6)
    + E(46, 46, 14.8, 13.8, mustard, 3, 4)
    + E(46, 46, 11.2, 10.2, mustardTint, 1.8, 1)
    + S('M46 46V36.4M46 46l8.4-4.6M46 46l8.4 4.6M46 46v9.6M46 46l-8.4 4.6M46 46l-8.4-4.6', paper, 2.2)
    + dot(46, 46, 1.6, paper),

  // 西瓜 — a wedge of watermelon
  watermelon: P('M4.6 22.6C12 44 24 54.6 32 56.6 40 54.6 52 44 59.4 22.6 41 30 23 30 4.6 22.6Z', jade, 3)
    + P('M8.8 23.4C15.6 41.4 25.6 50.4 32 52 38.4 50.4 48.4 41.4 55.2 23.4 39.6 29.2 24.4 29.2 8.8 23.4Z', paper, 2)
    + P('M11.4 23.6C17.8 39.4 26.4 47.2 32 48.6 37.6 47.2 46.2 39.4 52.6 23.6 39 27.6 25 27.6 11.4 23.6Z', red, 2.4)
    + [[20, 30], [27, 34], [36, 33.4], [44, 30], [24, 39.6], [32, 41], [40, 38.6]]
      .map(([x, y]) => P(`M${x} ${y}c-1-1.6-.4-3.2 1-3.4 1.4.2 1.6 1.8.6 3.4Z`, ink, 0.8)).join('')
    + S('M7.6 24.6c2.6 7.4 6 13.6 10.2 18.4', jadeTint, 1.8),

  // 冰淇淋 — an ice cream cone with two scoops
  ice_cream: P('M20 34 44 34 32.6 61C32.2 62 31.8 62 31.4 61Z', mustard, 3)
    + S('M23.6 38.6 38.6 52.6M30.4 36 41 45.6M22.6 44.6 34.4 35.4M26 51 40.6 39.6M29.6 56.6 42 37.6', ink, 1.4)
    + P('M17.6 34.6C14 32.6 13.4 27 17 24.6 17.6 17 26.6 14.6 31.4 19.6 36.4 14.4 46.8 17 47 24.6 50.6 27 50 32.6 46.4 34.6 44 36.8 40.6 35 38.6 36.4 36 38 33 36.2 31 37.4 28.6 38.6 25.8 36.6 24 37 21.4 37.8 18.6 36.4 17.6 34.6Z', paper, 2.8)
    + P('M20.6 20.4C19.6 11.4 26.6 5.4 33.6 6.4 40.8 7.4 45 13.6 43 20.4 40.4 22 37.4 20.4 35.4 22 32.8 23.6 30 21.8 27.6 22.8 24.8 24 22 22.4 20.6 20.4Z', redTint, 2.8)
    + P('M29.6 3.4c1.6-1 3.4-.4 3.8 1.4', 'none', 2)
    + dot(31.6, 6.4, 2.6, red)
    + S('M24.6 14c.8-2.6 2.8-4.6 5-5.4M20.6 28.6c.6-1.8 1.8-3.2 3.4-3.8', paper, 2.2),

  // 月饼 — a mooncake with a scalloped rim and a pressed flower pattern
  mooncake: E(32, 52.6, 26, 6, paperDeep, 2.6, 2)
    + P(scallop(32, 31, 26, 16), mustard, 3)
    + P(blob(32, 31, 18.4, 18.2, 3), mustard, 2.4)
    + [0, 1, 2, 3, 4, 5, 6, 7].map(k => {
      const a = (k * Math.PI) / 4;
      return dot(32 + Math.cos(a) * 14.6, 31 + Math.sin(a) * 14.6, 1.5, mustardTint);
    }).join('')
    + S('M32 18.6c4.4 4 4.4 8.4 0 12.4-4.4-4-4.4-8.4 0-12.4ZM32 43.4c4.4-4 4.4-8.4 0-12.4-4.4 4-4.4 8.4 0 12.4ZM19.6 31c4-4.4 8.4-4.4 12.4 0-4 4.4-8.4 4.4-12.4 0ZM44.4 31c-4-4.4-8.4-4.4-12.4 0 4 4.4 8.4 4.4 12.4 0Z', mustardTint, 2.2)
    + dot(32, 31, 2.4, red)
    + S('M14.6 20c2.2-3.4 5.2-5.8 8.6-7.2', mustardTint, 2.6),

  // 蛋糕 — a round cream cake with strawberries
  cake: S('M31 4.6c-1.4 1.4-1.4 3 0 4.2 1.4-1.2 1.4-2.8 0-4.2Z', mustard, 2.4)
    + P('M29.6 10h3v9h-3Z', duskTint, 1.8)
    + P('M7.4 30.6C7.4 25 18 20.8 32 20.8S56.6 25 56.6 30.6V52C56.6 57.4 46 60 32 60S7.4 57.4 7.4 52Z', paper, 3)
    + P('M7.4 38.4C14 42 50 42 56.6 38.4V44C50 47.6 14 47.6 7.4 44Z', redTint, 2)
    + S('M7.4 30.6C7.6 36 56.4 36 56.6 30.6', ink, 2.6)
    + S('M7.6 31.6c2 4.6 4 4.6 5.6 1.4 2 4.6 4 4.6 5.6 1.4 2 4.6 4 4.6 5.6 1.4 2 4.6 4 4.6 5.6 1.4 2 4.6 4 4.6 5.6 1.4 2 4.6 4 4.6 5.6 1.4 2 4.6 4 4.6 5.6 1.4 2 4.6 4 4.6 5.6 1.4', paperDeep, 2.2)
    + [[17, 25.4], [32, 25.6], [46.6, 25.4]].map(([x, y]) =>
      P(`M${x} ${y + 3.6}c-3.6-1.6-4.6-6-1.4-7.4 1.2-.6 2.6-.4 3.4.4.8-.8 2.2-1 3.4-.4 3.2 1.4 2.2 5.8-1.4 7.4-1.2.6-2.8.6-4 0Z`, red, 2)
      + S(`M${x + 0.2} ${y - 3.2}v-2.2`, jade, 2)).join('')
    + S('M11.6 47.6c.4 3 1.6 5 3.6 6', paperDeep, 2.6),

  // 面包 — a scored loaf of bread
  bread: P('M5.6 44.6C3.4 32 12 20.6 26.6 19.4 37 18.4 46 18.4 52 22.4 59.4 27.4 60.8 38 58.4 46.4 57 51.6 52.6 54.6 46.6 54.6H13.6C9.4 54.6 6.4 50 5.6 44.6Z', mustard, 3)
    + S('M18.6 25.6c3.4 2.4 5.4 5.6 6 9.6M30.4 22.6c3.4 2.4 5.4 5.6 6 9.6M42.2 23c3.4 2.4 5.4 5.6 6 9.6', ink, 2.4)
    + S('M19.8 27c2.4 2 3.8 4.4 4.4 7.2M31.6 24c2.4 2 3.8 4.4 4.4 7.2M43.4 24.4c2.4 2 3.8 4.4 4.4 7.2', mustardTint, 1.6)
    + S('M10.8 38.6c.4-4.6 2.4-8.4 5.8-11', mustardTint, 2.8)
    + S('M8.4 48.6c14 2 34 2.2 48 0', ink, 1.6),
};

/** The plain fallback: a covered plate, for an icon key with no drawing. */
const COVERED = plate(duskTint, paper,
  P('M10 44C10 30 20 22 32 22S54 30 54 44Z', paperDeep, 3) + dot(32, 19.6, 3.2, red) + S('M16 38c1-5 4-9 8-11', paper, 2.6), 46);

export const FOOD_KEYS: string[] = Object.keys(FOOD);

/** The food or drink drawn for a `Word.stall.icon` key, as an SVG string; `size` is the rendered width in CSS px. */
export function foodArt(key: string, size = 64): string {
  const body = FOOD[key] ?? COVERED;
  return `<svg class="art art-food art-food-${FOOD[key] ? key : 'unknown'}" viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
}

// ---------- customers ----------

export type Mood = 'calm' | 'worried' | 'happy' | 'gone';

const SKIN = ['#f6dcc2', '#efc59c', '#d49a6c', '#9c6644'];
const CLOTH = [red, jade, dusk, mustard, redTint, duskTint];
const HAIR_INK = ink;
const GREY = '#d8d0c4';

type HairStyle = 'crop' | 'bun' | 'long' | 'cap' | 'beanie' | 'pigtails' | 'grey' | 'curly';
const HAIRS: HairStyle[] = ['crop', 'bun', 'long', 'cap', 'beanie', 'pigtails', 'grey', 'curly'];

interface Person { skin: string; cloth: string; hair: HairStyle; face: 0 | 1 | 2; collar: 0 | 1 | 2 | 3; glasses: boolean; hat: string }

function person(seed: number): Person {
  const rng = mulberry32((seed + 1) * 0x9e3779b1);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)];
  const hair = HAIRS[((seed % HAIRS.length) + HAIRS.length) % HAIRS.length];
  return {
    hair,
    skin: pick(SKIN),
    cloth: pick(CLOTH),
    face: pick([0, 1, 2] as const),
    collar: pick([0, 1, 2, 3] as const),
    glasses: hair === 'grey' || rng() < 0.25,
    hat: pick([red, jade, dusk, mustard]),
  };
}

/** Head outline for each face shape, centred on (50, 42). */
const HEADS = [
  'M50 19.6c12.4 0 20.6 9.4 20.4 22.6-.2 13.4-8.6 22.2-20.4 22.2S29.8 55.6 29.6 42.2C29.4 29 37.6 19.6 50 19.6Z',
  'M50 18.4c11.4 0 18.6 9.6 18.6 23.4 0 13.8-7.6 24-18.6 24S31.4 55.6 31.4 41.8C31.4 28 38.6 18.4 50 18.4Z',
  'M50 20c12.6-.2 19.6 6.6 19.6 18.2 0 7-.6 13.6-4.4 19-3.4 4.8-9 7-15.2 7s-11.8-2.2-15.2-7c-3.8-5.4-4.4-12-4.4-19C30.4 26.6 37.4 19.8 50 20Z',
];

const torso = (c: Person) => P('M13 101C13.4 84 24 72.4 50 72s36.6 12 37 29Z', c.cloth, 3);
const neck = (c: Person) => P('M43.6 58h12.8l.8 15.4c-4.6 3-9.8 3-14.4 0Z', c.skin, 2.6);

function collar(c: Person): string {
  switch (c.collar) {
    case 0: return P('M40.6 72.4c5.6 2.6 13.2 2.6 18.8 0l.4 5.4c-6 2.6-13.6 2.6-19.6 0Z', paper, 2.2)
      + dot(50, 84, 1.8, paper) + dot(50, 92, 1.8, paper) + S('M50 79v22', ink, 1.6);
    case 1: return P('M42.4 72.6 50 84.4l7.6-11.8c-4.8 1.8-10.4 1.8-15.2 0Z', c.skin, 2.2);
    case 2: return S('M43 74.6c-1.4 6-1 11.4.6 16M57 74.6c1.4 6 1 11.4-.6 16', paper, 2.2)
      + dot(43.6, 91.6, 1.8, paper) + dot(56.4, 91.6, 1.8, paper)
      + P('M38 73.6C42 80 58 80 62 73.6', 'none', 2.6);
    default: return S('M39.4 74.6C44 82 50 88 56 101', ink, 2.4) + P('M40.6 72.4c5.6 2.6 13.2 2.6 18.8 0', 'none', 2.4);
  }
}

const ears = (c: Person) => E(30.4, 45, 3.6, 5, c.skin, 2.4, 1) + E(69.6, 45, 3.6, 5, c.skin, 2.4, 2);

/** Hair drawn behind the head (front view). */
function hairBehind(c: Person): string {
  if (c.hair === 'long') return P('M27.6 42C26 25.4 36 16.6 50 16.6S74 25.4 72.4 42l3.2 30.6c-8 4.6-43.2 4.6-51.2 0Z', HAIR_INK, 3);
  if (c.hair === 'pigtails') return E(25.6, 38, 7.4, 8, HAIR_INK, 3, 1) + E(74.4, 38, 7.4, 8, HAIR_INK, 3, 2)
    + P('M28.4 33.4l3.6 2.6-1.6 3.8-4-1.6Z', c.hat, 2) + P('M71.6 33.4 68 36l1.6 3.8 4-1.6Z', c.hat, 2);
  if (c.hair === 'bun') return E(50, 15.6, 8.4, 7.8, HAIR_INK, 3, 3);
  return '';
}

/** Hair or hat drawn over the head (front view). */
function hairOver(c: Person): string {
  switch (c.hair) {
    case 'crop': return P('M29.8 45.6C28 30 36.4 19 50 19s22 11 20.2 26.6c-1.6-6.2-4-10.4-7.6-13.2l-5.4 3.2-4.4-4.2-4.8 4-4.4-4-5 3.8-4-2.8c-3.4 3-5.6 7.4-6.6 12.4Z', HAIR_INK, 3);
    case 'bun': return P('M29.8 42C29.4 27.4 38 19.6 50 19.6s20.6 7.8 20.2 22.4c-3.2-8.4-10-12.8-20.2-12.8S33 33.6 29.8 42Z', HAIR_INK, 3)
      + S('M44 22.6c2-1 4.6-1.4 7-1', '#5a4636', 2);
    case 'long': return P('M30.2 41.2C30.6 27.4 38.6 19.8 50 19.8s19.4 7.6 19.8 21.4c-7-3.4-12.6-7.4-17.4-12.6-4.8 6-12.6 10.4-22.2 12.6Z', HAIR_INK, 3);
    case 'cap': return P('M30 36.4C30 24.6 38.4 16.8 50 16.8s20 7.8 20 19.6Z', c.hat, 3)
      + P('M29 36.4c11.8-2.6 30.2-2.6 47.4 1.4 1.4 1.6.6 3.4-1.4 3.6C58.6 38.8 42 38.6 29 40.6Z', c.hat, 2.8)
      + E(50, 17.6, 2.4, 1.6, c.hat, 2) + S('M50 19.6v15.6', ink, 1.6)
      + P('M30.6 40.4c-.4 3.4.2 6.4 1.6 8.8l2-8.6Z', HAIR_INK, 2) + P('M69.4 40.4c.4 3.4-.2 6.4-1.6 8.8l-2-8.6Z', HAIR_INK, 2);
    case 'beanie': return P('M29 38.4C28.4 23.6 37.6 14.6 50 14.6s21.6 9 21 23.8Z', c.hat, 3)
      + P('M27.6 33.4c14.4-3.2 30.4-3.2 44.8 0l.2 7.4c-14.4-3.2-30.6-3.2-45.2 0Z', paper, 2.6)
      + S('M33 33v6M39 32.2v6M45 31.8v6M51 31.8v6M57 32v6M63 32.6v6M68.4 33.2v6', paperDeep, 1.8)
      + E(50, 12.4, 5.6, 5.2, mustard, 2.6, 2);
    case 'pigtails': return P('M29.8 42C29.4 27.4 38 19.6 50 19.6s20.6 7.8 20.2 22.4c-3.6-6.6-9.6-11-17.6-12.2L50 25.8l-2.6 4C39.4 31 33.4 35.4 29.8 42Z', HAIR_INK, 3);
    case 'grey': return P('M29.8 46.6c-2-9.2.4-16.8 6.6-21 .4 6.2.2 12.4-1.6 21Z', GREY, 2.6)
      + P('M70.2 46.6c2-9.2-.4-16.8-6.6-21-.4 6.2-.2 12.4 1.6 21Z', GREY, 2.6)
      + S('M42 21.6c3-1.4 6-1.6 8.6-1M48 20.6c3.4-.6 6.6.2 9 1.6', GREY, 2.4)
      + S('M38 31.6c3.4-.8 6.4-.8 9 0', '#a8907a', 1.6);
    default: return P(curlyFront(), HAIR_INK, 3) + S('M40 24.6c2-1.4 4.4-2 6.6-1.8M56 25.6c2 .4 3.8 1.4 5 2.8', '#5a4636', 2);
  }
}

/** Hair or hat seen from behind, covering where the face would be. */
function hairBack(c: Person): string {
  const nape = 'M29.8 46C28.6 29.6 37 19.4 50 19.4S71.4 29.6 70.2 46c-.4 5-2 9-4.4 11.6-8.6 3.4-23 3.4-31.6 0-2.4-2.6-4-6.6-4.4-11.6Z';
  const under = P('M30.4 40c.4 7 2 12.6 4.4 17.6 8.6 3.4 22 3.4 30.6 0 2.4-5 4-10.6 4.4-17.6Z', HAIR_INK, 2.6);
  switch (c.hair) {
    case 'cap': return under + P('M30 40.6C29.4 26 38.4 16.8 50 16.8s20.6 9.2 20 23.8Z', c.hat, 3)
      + P('M45 35.6h10l-1 5h-8Z', paper, 2) + E(50, 17.6, 2.4, 1.6, c.hat, 2);
    case 'beanie': return under + P('M29 43C28.4 25.6 37.6 14.6 50 14.6s21.6 11 21 28.4Z', c.hat, 3)
      + P('M28.2 37.6c14.4 3 29.2 3 43.6 0l.2 7c-14.4 3-29.6 3-44.2 0Z', paper, 2.6)
      + E(50, 12.4, 5.6, 5.2, mustard, 2.6, 2);
    case 'grey': return P('M30 44c0-6 1.6-10.4 4.6-13.6 10 3 20.8 3 30.8 0 3 3.2 4.6 7.6 4.6 13.6 0 5.4-1.6 9.6-4.4 13-8.6 3.4-22.6 3.4-31.2 0C31.6 53.6 30 49.4 30 44Z', GREY, 2.6)
      + S('M36 40c4 1.4 9 2 14 2s10-.6 14-2', '#a8907a', 1.6);
    case 'long': return P('M27.6 42C26 25.4 36 16.6 50 16.6S74 25.4 72.4 42l3.2 30.6c-8 4.6-43.2 4.6-51.2 0Z', HAIR_INK, 3)
      + S('M50 18.6c-1 18 0 36 1 52', '#5a4636', 1.8);
    case 'curly': return P(scallop(50, 39, 22.6, 12), HAIR_INK, 3);
    case 'bun': return P(nape, HAIR_INK, 3) + E(50, 31, 8.6, 8, HAIR_INK, 3, 3) + S('M42 31.6c5 1.6 11 1.6 16 0', c.hat, 2.4);
    case 'pigtails': return P(nape, HAIR_INK, 3) + S('M50 20.6v34', '#5a4636', 1.8)
      + E(26.6, 42, 7.4, 8, HAIR_INK, 3, 1) + E(73.4, 42, 7.4, 8, HAIR_INK, 3, 2);
    default: return P(nape, HAIR_INK, 3) + S('M44 28c2 4 5 6 9 7', '#5a4636', 1.8);
  }
}

/** Curly hair round the top of the head, front view: bumps outside, a soft hairline inside. */
function curlyFront(): string {
  const pts: Pt[] = [];
  for (let i = 0, a = 165; a <= 375; a += 15, i++) {
    const r = i % 2 === 0 ? 1 : 0.9;
    const t = (a * Math.PI) / 180;
    pts.push([50 + Math.cos(t) * 24.6 * r, 40 + Math.sin(t) * 23.6 * r]);
  }
  pts.push([66.4, 40], [62, 31.4], [55, 28.4], [50, 30.6], [45, 28.4], [38, 31.4], [33.6, 40]);
  return smooth(pts);
}

function face(c: Person, mood: Mood): string {
  const blush = (o: number) => F(blob(38.6, 51.6, 3.8, 2.2, 1), redTint, o) + F(blob(61.4, 51.6, 3.8, 2.2, 2), redTint, o);
  const glasses = c.glasses
    ? P(blob(42, 44.4, 5.4, 4.6, 1), 'none', 2) + P(blob(58, 44.4, 5.4, 4.6, 2), 'none', 2) + S('M47.4 43.6c1.8-1 3.4-1 5.2 0', ink, 2)
    : '';
  const nose = S('M50.4 46.6c-.6 1.6-1.4 2.6-2.4 3.2', '#7a5a44', 1.8);
  switch (mood) {
    case 'calm': return blush(0.6) + dot(42, 44.4, 2.4) + dot(58, 44.4, 2.4)
      + S('M38.6 38.6c2-1 4.6-1.2 6.6-.4M55 38.2c2-.8 4.6-.6 6.6.4', ink, 2)
      + nose + S('M45.4 54.4c2.8 2 6.4 2 9.2 0', ink, 2.4) + glasses;
    case 'worried': return dot(42, 45, 2.2) + dot(58, 45, 2.2)
      + S('M37.8 39.8c2.6.2 5-.8 6.8-2.8M62.2 39.8c-2.6.2-5-.8-6.8-2.8', ink, 2.2)
      + nose + S('M44.4 56.4c1.6-1.6 3-1.6 4 0s2.4 1.6 3.6 0 2.6-1.6 3.8 0', ink, 2.2)
      + P('M68.4 31.6c1.8 2.6 2.8 4.4 2.8 5.8 0 1.8-1.2 2.8-2.8 2.8s-2.8-1-2.8-2.8c0-1.4 1-3.2 2.8-5.8Z', duskTint, 1.8)
      + glasses;
    case 'happy': return blush(1) + S('M38.2 45.6c1.6-3.4 5.8-3.4 7.4 0M54.4 45.6c1.6-3.4 5.8-3.4 7.4 0', ink, 2.4)
      + S('M38.4 37.6c2-1.6 4.6-1.8 6.6-1M55 36.6c2-.8 4.6-.6 6.6 1', ink, 2)
      + nose + P('M42.6 52.6c4.6 1.6 10.2 1.6 14.8 0-.6 5-3.6 7.6-7.4 7.6s-6.8-2.6-7.4-7.6Z', red, 2.2)
      + F('M45.6 57.6c2.6-1.4 6.2-1.4 8.8 0-2.6 2-6.2 2-8.8 0Z', redTint)
      + glasses;
    default: return '';
  }
}

/** Little marks around the figure that make each mood easy to read at a glance. */
function moodMarks(mood: Mood): string {
  if (mood === 'happy') {
    const spark = (x: number, y: number, s: number) =>
      P(`M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}Z`, mustard, 1.6);
    return spark(15, 24, 6) + spark(85, 18, 5) + spark(88, 52, 4) + dot(14, 44, 1.8, mustard);
  }
  if (mood === 'worried') return S('M14 22l4 3M12 31h5M84 22l-4 3M86 31h-5', ink, 2.2);
  if (mood === 'gone') return S('M77 17.6c3.4 0 4.6 1.2 4.6 4.6M90.2 17.6c-3.4 0-4.6 1.2-4.6 4.6M77 30.8c3.4 0 4.6-1.2 4.6-4.6M90.2 30.8c-3.4 0-4.6-1.2-4.6-4.6', red, 3.2)
    + S('M6 64h9M3 72h11M7 80h8', duskTint, 2.8);
  return '';
}

/**
 * A customer as an SVG string. The same seed always draws the same person, mixed from
 * face shape, hair or hat, skin and clothing; `mood` changes the expression
 * (`gone` turns them around to walk off).
 */
export function customerArt(seed: number, mood: Mood, size = 100): string {
  const c = person(seed);
  const head = HEADS[c.face];
  let body: string;
  if (mood === 'gone') {
    body = `<g transform="translate(8 0)" opacity=".85">`
      + torso(c) + neck(c) + ears(c) + P(head, c.skin, 3) + hairBack(c)
      + S('M50 74v27', ink, 1.6)
      + '</g>';
  } else {
    const lift = mood === 'happy' ? -2 : 0;
    const tilt = mood === 'worried' ? 'rotate(-4 50 66)' : 'rotate(0)';
    body = `<g transform="translate(0 ${lift})">` + torso(c) + hairBehind(c) + neck(c) + collar(c)
      + `<g transform="${tilt}">` + ears(c) + P(head, c.skin, 3) + hairOver(c) + face(c, mood) + '</g>'
      + '</g>';
  }
  return `<svg class="art art-customer" data-mood="${mood}" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">${moodMarks(mood)}${body}</svg>`;
}
