// Journey artwork: one backdrop per stage scene, the signpost and its boards, the rope bridge
// and its planks, villager and traveller figures, the gate, and the map's nodes and road.
// Same paper-cut street-market look as src/art/ui.ts and src/art/food.ts: flat shapes, a thick
// ink outline with round joins, slightly wobbly hand-cut edges, the shared palette and its tints.
// Backdrops are drawn in a 360 x 200 box, anchored to the bottom so the ground always shows.

import { PALETTE } from './ui';
import { customerArt } from './food';

const { paper, ink, red, mustard, jade, dusk, paperDeep, redTint, mustardTint, jadeTint, duskTint } = PALETTE;
/** Paler tints of the palette, for skies and far distance. */
const PALE = { mustard: '#f8e6b8', jade: '#d3e8df', dusk: '#c9d3e4', red: '#f5d2c5', ink: '#6b5848' } as const;

type Pt = [number, number];
const f = (n: number) => String(Math.round(n * 10) / 10);

const L = (w = 3) => `stroke="${ink}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
const P = (d: string, fill: string, w = 3) => `<path d="${d}" fill="${fill}" ${L(w)}/>`;
const S = (d: string, color: string = ink, w = 2) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const F = (d: string, fill: string, opacity = 1) => `<path d="${d}" fill="${fill}"${opacity < 1 ? ` opacity="${opacity}"` : ''}/>`;
const wrap = (cls: string, w: number, h: number, size: number, body: string, extra = '') =>
  `<svg class="art ${cls}" viewBox="0 0 ${w} ${h}" width="${size}" height="${Math.round((size * h) / w)}" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg"${extra}>${body}</svg>`;

/** Deterministic wobble in [-a, a]. */
const jit = (seed: number, i: number, a = 1) => Math.sin(seed * 12.9898 + i * 78.233) * a;

/** A hand-cut polygon: straight cuts with a little wobble at each corner. */
function cut(pts: Pt[], seed = 0, a = 0.7): string {
  return pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f(x + jit(seed, i * 2, a))} ${f(y + jit(seed, i * 2 + 1, a))}`).join('') + 'Z';
}

/** Smooth closed curve through the points (Catmull-Rom as cubic Béziers). */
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

function blob(cx: number, cy: number, rx: number, ry: number, seed = 0, j = 0.05, n = 12): string {
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const k = 1 + j * Math.sin(i * 2.3 + seed * 1.7);
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return smooth(pts);
}

// ---------- shared scene parts (360 x 200 box) ----------

const W = 360, H = 200;

const sky = (color: string) => `<rect x="-20" y="-20" width="${W + 40}" height="${H + 40}" fill="${color}"/>`;

function sun(x: number, y: number, r: number, color: string = mustard): string {
  let rays = '';
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    rays += `M${f(x + Math.cos(a) * (r + 5))} ${f(y + Math.sin(a) * (r + 5))}L${f(x + Math.cos(a) * (r + 11))} ${f(y + Math.sin(a) * (r + 11))}`;
  }
  return S(rays, color, 3) + P(blob(x, y, r, r, 3, 0.03), color);
}

const moon = (x: number, y: number, r: number) =>
  P(`M${x} ${y - r}A${r} ${r} 0 1 0 ${x + r * 0.95} ${y + r * 0.3}A${r * 0.8} ${r * 0.8} 0 1 1 ${x} ${y - r}Z`, mustardTint);

function cloud(x: number, y: number, s: number, fill: string = paper): string {
  return `<g transform="translate(${x} ${y}) scale(${s})">`
    + P('M-22 6c-6 0-8-8-2-10 0-7 9-9 13-4 3-7 15-7 17 1 5-3 12 0 11 6 6 1 6 7 0 7Z', fill, f2(2.6 / s)) + '</g>';
}
const f2 = (n: number) => Math.round(n * 10) / 10;

function stars(pts: Pt[]): string {
  return pts.map(([x, y], i) => i % 3 === 0
    ? F(`M${x} ${y - 4}Q${x} ${y} ${x + 4} ${y}Q${x} ${y} ${x} ${y + 4}Q${x} ${y} ${x - 4} ${y}Q${x} ${y} ${x} ${y - 4}Z`, mustardTint)
    : `<circle cx="${x}" cy="${y}" r="1.6" fill="${mustardTint}"/>`).join('');
}

/** A band of rolling hills from edge to edge, closed at the bottom. */
function hills(y: number, amp: number, fill: string, seed: number, bumps = 4): string {
  const pts: Pt[] = [[-20, y + amp]];
  for (let i = 0; i <= bumps * 2; i++) {
    const x = -20 + (i / (bumps * 2)) * (W + 40);
    pts.push([x, y + (i % 2 === 0 ? amp * 0.5 : -amp) + jit(seed, i, amp * 0.35)]);
  }
  pts.push([W + 20, y + amp]);
  return P(`${smooth(pts, false)}L${W + 20} ${H + 20}L-20 ${H + 20}Z`, fill);
}

/** Flat ground from `y` down, with a slightly uneven top edge. */
const ground = (y: number, fill: string, seed = 1) =>
  P(`M-20 ${y + jit(seed, 1, 1.5)}C90 ${y - 3} 250 ${y + 3} ${W + 20} ${y + jit(seed, 2, 1.5)}V${H + 20}H-20Z`, fill);

/** Little tufts of grass along a line. */
const tufts = (pts: Pt[], color: string = jade) =>
  S(pts.map(([x, y]) => `M${x - 4} ${y}l2-6 2 5 2-7 2 8`).join(''), color, 2.2);

/** A Chinese roof with upturned eaves sitting on (x .. x+w) at height `y`; `rh` tall. */
function roof(x: number, y: number, w: number, rh: number, fill: string, seed = 0): string {
  const e = Math.max(6, w * 0.16);
  const tipL: Pt = [x - e - 5, y - 7], tipR: Pt = [x + w + e + 5, y - 7];
  const d = `M${f(tipL[0])} ${f(tipL[1])}Q${f(x - e + 1)} ${y + 2} ${f(x - e + 7)} ${y + 2}H${f(x + w + e - 7)}`
    + `Q${f(x + w + e - 1)} ${y + 2} ${f(tipR[0])} ${f(tipR[1])}`
    + `Q${f(x + w + e - 9 + jit(seed, 1))} ${f(y - rh * 0.45)} ${f(x + w - w * 0.1)} ${f(y - rh)}`
    + `H${f(x + w * 0.1)}Q${f(x - e + 9 + jit(seed, 2))} ${f(y - rh * 0.45)} ${f(tipL[0])} ${f(tipL[1])}Z`;
  let tiles = '';
  const n = Math.max(3, Math.round(w / 12));
  for (let i = 1; i < n; i++) {
    const tx = x + (w * i) / n;
    tiles += `M${f(tx)} ${f(y - rh + 3)}L${f(tx + (tx - (x + w / 2)) * 0.25)} ${f(y - 2)}`;
  }
  return P(d, fill) + S(tiles, 'rgba(43,33,24,.35)', 1.6)
    + S(`M${f(x + w * 0.1 - 4)} ${f(y - rh - 1)}H${f(x + w - w * 0.1 + 4)}`, ink, 4);
}

/** A round lattice window. */
const roundWindow = (cx: number, cy: number, r: number) =>
  P(blob(cx, cy, r, r, cx, 0.02, 10), paper, 2.4) + S(`M${cx - r} ${cy}H${cx + r}M${cx} ${cy - r}V${cy + r}`, ink, 1.6);
const squareWindow = (x: number, y: number, s: number, fill: string = paper) =>
  P(cut([[x, y], [x + s, y], [x + s, y + s], [x, y + s]], x), fill, 2.4) + S(`M${x + s / 2} ${y}V${y + s}M${x} ${y + s / 2}H${x + s}`, ink, 1.4);

interface HouseOpts { wall?: string; roof?: string; door?: string; windows?: 'round' | 'square' | 'none'; seed?: number }

/** A one-storey house whose wall stands on `by`, from x to x+w, h tall. */
function house(x: number, by: number, w: number, h: number, o: HouseOpts = {}): string {
  const seed = o.seed ?? x;
  const wall = P(cut([[x, by], [x, by - h], [x + w, by - h], [x + w, by]], seed), o.wall ?? paper);
  const dw = Math.min(18, w * 0.28), dh = Math.min(h * 0.62, 30);
  const door = P(`M${x + w / 2 - dw / 2} ${by}V${by - dh + dw / 2}Q${x + w / 2 - dw / 2} ${by - dh} ${x + w / 2} ${by - dh}Q${x + w / 2 + dw / 2} ${by - dh} ${x + w / 2 + dw / 2} ${by - dh + dw / 2}V${by}Z`, o.door ?? red, 2.6);
  const wy = by - h * 0.62;
  const win = o.windows === 'none' ? '' : o.windows === 'square'
    ? squareWindow(x + w * 0.1, wy - 5, Math.min(12, w * 0.2)) + squareWindow(x + w * 0.9 - Math.min(12, w * 0.2), wy - 5, Math.min(12, w * 0.2))
    : w > 50 ? roundWindow(x + w * 0.18, wy, Math.min(7, w * 0.1)) + roundWindow(x + w * 0.82, wy, Math.min(7, w * 0.1)) : '';
  return wall + door + win + roof(x, by - h, w, Math.max(14, w * 0.34), o.roof ?? dusk, seed);
}

/** A pagoda of `tiers` storeys standing on `by`, centred on cx. */
function pagoda(cx: number, by: number, w: number, tiers: number, o: { wall?: string; roof?: string } = {}): string {
  let out = '';
  let y = by;
  for (let t = 0; t < tiers; t++) {
    const tw = w * (1 - t * 0.16), th = 16 - t;
    out += P(cut([[cx - tw / 2, y], [cx - tw / 2, y - th], [cx + tw / 2, y - th], [cx + tw / 2, y]], cx + t), o.wall ?? paper, 2.6)
      + (t === 0 ? P(`M${cx - 4} ${y}v-9h8v9Z`, red, 2) : S(`M${cx - 3} ${y - th + 5}h6`, ink, 2))
      + roof(cx - tw / 2, y - th, tw, 9, o.roof ?? red, cx + t);
    y -= th + 9;
  }
  return out + S(`M${cx} ${y + 2}v-12`, ink, 2.6) + P(blob(cx, y - 11, 2.6, 2.6, 1), mustard, 2);
}

function tree(x: number, by: number, s: number, kind: 'round' | 'pine' | 'willow' = 'round', fill: string = jade): string {
  if (kind === 'pine') {
    const tiers = [0, 1, 2].map(i => {
      const w = (26 - i * 6) * s, ty = by - 8 * s - i * 13 * s;
      return P(cut([[x - w, ty], [x, ty - 22 * s], [x + w, ty]], x + i, 0.6), fill, 2.6);
    }).join('');
    return P(cut([[x - 3 * s, by], [x - 3 * s, by - 10 * s], [x + 3 * s, by - 10 * s], [x + 3 * s, by]], x), mustard, 2.4) + tiers;
  }
  const trunk = P(`M${x - 3.5 * s} ${by}C${x - 2 * s} ${by - 14 * s} ${x - 3 * s} ${by - 22 * s} ${x - 1 * s} ${by - 30 * s}h${3 * s}C${x + 3 * s} ${by - 22 * s} ${x + 2 * s} ${by - 14 * s} ${x + 4 * s} ${by}Z`, mustard, 2.4);
  const crown = P(blob(x, by - 40 * s, 22 * s, 18 * s, x, 0.09, 14), fill);
  if (kind === 'willow') {
    let strands = '';
    for (let i = -3; i <= 3; i++) strands += `M${f(x + i * 6 * s)} ${f(by - 38 * s)}q${f(-3 * s)} ${f(14 * s)} ${f(1 * s)} ${f(26 * s + Math.abs(i) * -2 * s)}`;
    return trunk + crown + S(strands, ink, 2.6) + S(strands, fill === jade ? jadeTint : jade, 1.2);
  }
  return trunk + crown + S(`M${f(x - 12 * s)} ${f(by - 46 * s)}q${f(4 * s)} ${f(-6 * s)} ${f(10 * s)} ${f(-7 * s)}`, jadeTint, 2.4);
}

function bamboo(x: number, by: number, h: number): string {
  let out = P(cut([[x - 2.6, by], [x - 2.2, by - h], [x + 2.2, by - h], [x + 2.6, by]], x, 0.3), jade, 2.2);
  for (let y = by - 14; y > by - h + 4; y -= 14) out += S(`M${x - 3} ${y}h6`, ink, 1.8);
  out += P(`M${x} ${by - h * 0.7}q10-6 18-3q-8 6-18 3Z`, jadeTint, 1.8) + P(`M${x} ${by - h * 0.45}q-10-6-17-2q8 5 17 2Z`, jadeTint, 1.8);
  return out;
}

function lanterns(x1: number, x2: number, y: number, n: number, sag = 10): string {
  let out = S(`M${x1} ${y}Q${(x1 + x2) / 2} ${y + sag * 2} ${x2} ${y}`, ink, 1.8);
  for (let i = 1; i <= n; i++) {
    const t = i / (n + 1);
    const lx = x1 + (x2 - x1) * t;
    const ly = y + sag * 2 * 2 * t * (1 - t) * 1 + 2;
    out += S(`M${f(lx)} ${f(ly)}v3`, ink, 1.6)
      + P(blob(lx, ly + 10, 6.4, 7.2, i, 0.02, 10), i % 3 === 2 ? mustard : red, 2.2)
      + S(`M${f(lx - 3)} ${f(ly + 4)}h6M${f(lx - 3)} ${f(ly + 16)}h6`, ink, 2)
      + S(`M${f(lx)} ${f(ly + 17.5)}v4`, mustard, 2);
  }
  return out;
}

/** A market stall with a scalloped striped awning, front edge on `by`. */
function stall(x: number, by: number, w: number, stripe: string, goods: string[] = [red, mustard, jade]): string {
  const top = by - 46, n = 4, sw = w / n;
  let awn = '';
  for (let i = 0; i < n; i++) awn += F(`M${x + i * sw} ${top}h${sw}v12h-${sw}Z`, i % 2 ? paper : stripe);
  let scal = `M${x} ${top + 12}`;
  for (let i = 0; i < n; i++) scal += `q${sw / 2} 10 ${sw} 0`;
  const items = goods.map((g, i) => P(blob(x + w * (0.22 + i * 0.28), by - 21, 6, 5, i), g, 2.2)).join('');
  return S(`M${x + 4} ${top}V${by - 18}M${x + w - 4} ${top}V${by - 18}`, ink, 3)
    + P(cut([[x - 2, by], [x - 2, by - 18], [x + w + 2, by - 18], [x + w + 2, by]], x), paperDeep, 2.6)
    + S(`M${x + 6} ${by - 9}h${w - 12}`, 'rgba(43,33,24,.4)', 1.6)
    + items
    + awn + P(`${scal}V${top}H${x}Z`, 'none', 2.6)
    + P(`M${x - 4} ${top + 1}L${x + 4} ${top - 9}H${x + w - 4}L${x + w + 4} ${top + 1}Z`, stripe, 2.6);
}

function water(y: number, fill: string = duskTint): string {
  let waves = '';
  for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++) {
    const wx = 14 + i * 62 + (row % 2) * 30, wy = y + 10 + row * 12;
    waves += `M${wx} ${wy}q6-5 12 0t12 0`;
  }
  return P(`M-20 ${y}C80 ${y - 3} 280 ${y + 3} ${W + 20} ${y}V${H + 20}H-20Z`, fill) + S(waves, paper, 2.2);
}

function fence(x1: number, x2: number, by: number): string {
  let posts = '';
  for (let x = x1; x <= x2; x += 12) posts += P(cut([[x - 2.6, by], [x - 2.6, by - 15], [x, by - 19], [x + 2.6, by - 15], [x + 2.6, by]], x, 0.3), paper, 2);
  return S(`M${x1} ${by - 11}H${x2}M${x1} ${by - 5}H${x2}`, ink, 2.4) + posts;
}

const flowers = (pts: Pt[]) => pts.map(([x, y], i) =>
  S(`M${x} ${y}v8`, jade, 2) + P(blob(x, y, 3.6, 3.6, i, 0.15, 8), i % 2 ? red : mustard, 1.8)).join('');

function rock(x: number, by: number, s: number, fill: string = duskTint): string {
  return P(cut([[x - 14 * s, by], [x - 11 * s, by - 10 * s], [x - 3 * s, by - 16 * s], [x + 8 * s, by - 13 * s], [x + 14 * s, by]], x, 0.8), fill, 2.6)
    + S(`M${x - 4 * s} ${by - 11 * s}q3 4 2 9`, 'rgba(43,33,24,.4)', 1.6);
}

// ---------- the twelve backdrops ----------

type Painter = () => string;

const SCENES: Record<string, { sky: string; far: string; paint: Painter }> = {
  village: {
    sky: PALE.mustard, far: duskTint,
    paint: () => sun(300, 44, 17) + cloud(90, 40, 1) + hills(112, 14, duskTint, 1) + hills(134, 10, jadeTint, 2, 3)
      + ground(150, PALE.jade) + tree(36, 150, 0.95) + house(70, 150, 78, 42, { roof: dusk })
      + house(214, 152, 64, 36, { roof: red, windows: 'square' }) + tree(318, 152, 1.05, 'round')
      + fence(160, 204, 156) + tufts([[22, 178], [150, 184], [300, 180], [250, 192]]),
  },
  teahouse: {
    sky: PALE.red, far: redTint,
    paint: () => cloud(60, 34, 0.9) + cloud(250, 26, 0.7) + hills(118, 12, PALE.dusk, 3)
      + ground(150, paperDeep, 2)
      + house(92, 150, 150, 38, { wall: paper, roof: jade, door: red, windows: 'round' })
      + house(112, 112 + 1, 110, 28, { wall: mustardTint, roof: jade, windows: 'square', door: mustard })
      + lanterns(70, 270, 118, 4, 6)
      + S('M262 150V80', ink, 3) + P(cut([[262, 82], [290, 84], [288, 120], [262, 118]], 9), red, 2.6)
      + `<text x="275" y="108" font-size="20" font-weight="800" fill="${paper}" text-anchor="middle">茶</text>`
      + tree(36, 152, 1.1, 'willow') + tree(330, 154, 0.8, 'round'),
  },
  market: {
    sky: mustardTint, far: redTint,
    paint: () => hills(116, 10, PALE.red, 4)   // no sun: the lantern string fills the sky, and signs cover the middle
      + house(10, 118, 70, 30, { roof: dusk, windows: 'square' }) + house(270, 118, 80, 32, { roof: red })
      + ground(146, paperDeep, 3)
      + lanterns(-10, 370, 24, 6, 7)
      + stall(14, 160, 100, red) + stall(130, 156, 100, jade, [mustard, red, paper]) + stall(246, 160, 100, dusk, [red, jadeTint, mustard]),
  },
  courtyard: {
    sky: PALE.dusk, far: duskTint,
    paint: () => cloud(300, 32, 0.9) + tree(240, 112, 1.3, 'round')
      + P(cut([[-20, 150], [-20, 90], [380, 90], [380, 150]], 4), paper)
      + P('M-24 90 L-20 78 H380 L384 90Z', dusk, 2.8)
      + S('M0 84H360', 'rgba(255,248,238,.5)', 1.6)
      + P(blob(180, 116, 30, 30, 2, 0.02, 16), PALE.jade, 3)
      + tree(186, 146, 0.5, 'round') + bamboo(170, 146, 34)
      + squareWindow(54, 104, 22, PALE.dusk) + squareWindow(286, 104, 22, PALE.dusk)
      + ground(150, paperDeep, 4)
      + S('M0 166H360M0 184H360M30 150V166M90 150V166M150 150V166M210 150V166M270 150V166M330 150V166M60 166V184M120 166V184M180 166V184M240 166V184M300 166V184', 'rgba(43,33,24,.25)', 1.6)
      + P(cut([[300, 152], [300, 138], [312, 132], [324, 138], [324, 152]], 7), red, 2.4) + flowers([[306, 128], [318, 126]]),
  },
  clocktower: {
    sky: PALE.jade, far: jadeTint,
    paint: () => cloud(70, 36, 1) + cloud(300, 52, 0.7) + hills(122, 10, jadeTint, 5)
      + house(20, 150, 90, 36, { roof: red, windows: 'square' }) + house(250, 150, 90, 40, { roof: dusk })
      + P(cut([[156, 150], [156, 62], [204, 62], [204, 150]], 5), paperDeep)
      + roof(156, 62, 48, 18, red, 5) + S('M180 42V30', ink, 2.6) + P(blob(180, 28, 3, 3, 2), mustard, 2)
      + P(blob(180, 86, 15, 15, 1, 0.01, 16), paper, 3)
      + S('M180 86V76M180 86l7 4', ink, 2.6)
      + S('M180 73v2M193 86h-2M180 99v-2M167 86h2', ink, 1.8)
      + P('M172 150v-22q8-8 16 0v22Z', red, 2.6) + squareWindow(172, 106, 16)
      + ground(150, PALE.jade, 5) + tufts([[40, 176], [120, 186], [260, 178], [330, 190]]),
  },
  crossroads: {
    sky: PALE.mustard, far: duskTint,
    paint: () => sun(64, 40, 14) + cloud(270, 34, 0.9) + hills(104, 16, duskTint, 6) + pagoda(292, 116, 30, 3)
      + hills(124, 10, jadeTint, 7, 3) + ground(140, PALE.jade, 6)
      + P('M150 200 C160 170 168 150 120 140 L104 141 C150 152 136 176 112 200Z', mustardTint, 2.6)
      + P('M206 200 C200 170 196 150 250 140 L266 141 C214 152 224 176 248 200Z', mustardTint, 2.6)
      + P('M112 200 C150 176 140 156 176 150 C214 156 210 176 248 200Z', mustardTint, 2.6)
      + tree(40, 160, 0.9, 'pine') + tree(70, 150, 0.7, 'pine') + tree(330, 166, 1, 'round')
      + tufts([[20, 190], [300, 194], [90, 184]]),
  },
  workshop: {
    sky: paperDeep, far: duskTint,
    paint: () => cloud(110, 30, 0.8) + hills(118, 10, PALE.dusk, 8)
      + P(cut([[226, 96], [226, 56], [244, 56], [244, 96]], 8), redTint, 2.8)
      + P(blob(240, 44, 9, 7, 1, 0.1), paper, 2.4) + P(blob(252, 28, 12, 9, 2, 0.1), paper, 2.4) + P(blob(270, 14, 14, 10, 3, 0.1), paper, 2.4)
      + house(70, 150, 190, 52, { wall: mustardTint, roof: dusk, windows: 'square', door: jade })
      + ground(150, paperDeep, 8)
      + [0, 1, 2].map(i => P(blob(300 + i * 16, 156, 8, 8, i, 0.02, 10), mustard, 2.4) + `<circle cx="${300 + i * 16}" cy="156" r="3" fill="none" stroke="${ink}" stroke-width="1.6"/>`).join('')
      + [0, 1].map(i => P(blob(308 + i * 16, 142, 8, 8, i + 3, 0.02, 10), mustard, 2.4) + `<circle cx="${308 + i * 16}" cy="142" r="3" fill="none" stroke="${ink}" stroke-width="1.6"/>`).join('')
      + P(blob(36, 150, 20, 20, 5, 0.01, 16), 'none', 4) + S('M36 130V170M16 150H56M22 136l28 28M50 136l-28 28', ink, 2.4)
      + P(blob(36, 150, 5, 5, 6), red, 2.4),
  },
  garden: {
    sky: PALE.jade, far: jadeTint,
    paint: () => sun(312, 36, 13) + hills(110, 12, jadeTint, 9)
      + ground(120, PALE.jade, 9)
      + P(cut([[30, 126], [30, 104], [78, 104], [78, 126]], 9), paper, 2.6) + roof(30, 104, 48, 16, red, 9)
      + S('M36 126V108M72 126V108', red, 3)
      + P('M-20 150C60 136 300 136 380 150V200H-20Z', duskTint, 3)
      + S('M40 164q6-5 12 0t12 0M180 176q6-5 12 0t12 0M290 162q6-5 12 0t12 0', paper, 2.2)
      + P('M110 150Q180 96 250 150L236 150Q180 116 124 150Z', red, 3)
      + S('M130 141L132 127M150 128L151 114M180 121V108M210 128L209 114M230 141L228 127', ink, 2)
      + S('M126 127Q180 90 234 127', ink, 2.6)
      + rock(40, 146, 1.1) + rock(318, 148, 1.3, paperDeep)
      + bamboo(300, 136, 66) + bamboo(316, 138, 52) + bamboo(16, 136, 58)
      + flowers([[80, 130], [94, 134], [264, 128], [278, 134]]),
  },
  bazaar: {
    sky: dusk, far: '#2e4468',
    paint: () => moon(298, 40, 16) + stars([[30, 30], [80, 18], [130, 44], [190, 22], [240, 50], [340, 80], [60, 70], [160, 70]])
      + hills(116, 8, '#2e4468', 10)
      + [[16, red], [126, mustard], [236, jade]].map(([x, c], i) => {
        const tx = Number(x);
        return P(cut([[tx, 154], [tx, 114], [tx + 108, 114], [tx + 108, 154]], i), paperDeep, 2.8)
          + P(cut([[tx - 8, 116], [tx + 54, 72], [tx + 116, 116]], i + 5, 0.5), String(c), 3)
          + S(`M${tx + 54} 72V60`, ink, 2.4) + P(`M${tx + 54} 60l12 4-12 4Z`, red, 2)
          + P(`M${tx + 40} 154V128Q${tx + 54} 118 ${tx + 68} 128V154Z`, '#2e4468', 2.6)
          + S(`M${tx + 8} 124H${tx + 30}M${tx + 78} 124H${tx + 100}`, 'rgba(43,33,24,.35)', 2);
      }).join('')
      + ground(154, '#2e4468', 10) + lanterns(-10, 370, 92, 7, 5)
      + S('M20 176h40M140 186h60M270 178h50', duskTint, 2.4),
  },
  riverside: {
    sky: PALE.dusk, far: duskTint,
    paint: () => sun(70, 40, 13, mustardTint) + cloud(250, 30, 1) + hills(96, 18, duskTint, 11) + hills(110, 10, PALE.jade, 12)
      + ground(118, PALE.jade, 11)
      + water(132)
      + P('M150 158H232L222 172H160Z', mustard, 2.8) + S('M190 158V112', ink, 2.6)
      + P(cut([[192, 114], [222, 150], [192, 150]], 4, 0.5), paper, 2.6) + S('M196 128l10 14', 'rgba(43,33,24,.3)', 1.6)
      + tree(32, 132, 1.1, 'willow') + tree(330, 130, 0.9, 'willow')
      + S('M290 200V176M298 200V170M306 200V178M282 200V180', jade, 2.6)
      + P(blob(298, 166, 2.6, 7, 1), mustard, 1.8) + P(blob(290, 172, 2.6, 7, 2), mustard, 1.8),
  },
  school: {
    sky: PALE.mustard, far: jadeTint,
    paint: () => cloud(60, 30, 0.9) + cloud(240, 40, 0.7) + hills(116, 10, jadeTint, 13)
      + P(cut([[60, 150], [60, 92], [262, 92], [262, 150]], 13), paper)
      + roof(60, 92, 202, 22, red, 13)
      + [0, 1, 2, 3, 4, 5].map(i => i === 2 || i === 3 ? '' : squareWindow(72 + i * 32, 104, 18, PALE.dusk)).join('')
      + [0, 1, 2, 3, 4, 5].map(i => i === 2 || i === 3 ? '' : squareWindow(72 + i * 32, 126, 18, PALE.dusk)).join('')
      + P('M144 150V118H178V150Z', jade, 2.8) + S('M161 118V150', ink, 2)
      + P(cut([[138, 98], [184, 98], [184, 112], [138, 112]], 2), mustardTint, 2.4)
      + `<text x="161" y="109.5" font-size="11" font-weight="800" fill="${ink}" text-anchor="middle">学校</text>`
      + S('M304 150V48', ink, 3) + P('M306 50q14-4 28 2q-14 5-28 14Z', red, 2.6)
      + ground(150, PALE.jade, 13) + tree(28, 152, 0.9) + fence(240, 300, 160) + tufts([[30, 180], [200, 186], [330, 182]]),
  },
  city: {
    sky: duskTint, far: dusk,
    paint: () => moon(56, 36, 13) + stars([[110, 20], [190, 34], [280, 16], [340, 40]])
      + [[0, 64, 70], [56, 50, 96], [100, 70, 56], [232, 58, 90], [286, 80, 64], [326, 50, 80]].map(([x, w, h], i) =>
        P(cut([[x, 152], [x, 152 - h], [x + w, 152 - h], [x + w, 152]], i), i % 2 ? dusk : '#2e4468', 2.8)
        + Array.from({ length: Math.floor((h - 16) / 16) }, (_, r) =>
          Array.from({ length: Math.floor((w - 10) / 14) }, (_, c) =>
            F(`M${x + 8 + c * 14} ${152 - h + 10 + r * 16}h7v8h-7Z`, (r + c + i) % 3 ? mustardTint : PALE.dusk)).join('')).join('')).join('')
      + pagoda(196, 152, 40, 4, { roof: red, wall: paperDeep })
      + ground(152, PALE.ink, 14)
      + `<path d="M0 176H360" fill="none" stroke="${mustardTint}" stroke-width="3" stroke-dasharray="16 14"/>`
      + lanterns(-10, 150, 158, 3, 4) + lanterns(220, 370, 160, 3, 4),
  },
};

export const SCENE_KEYS: string[] = Object.keys(SCENES);

/** The backdrop for a stage scene, filling its box (cropped at the sides, never at the ground). */
export function sceneArt(scene: string): string {
  const s = SCENES[scene] ?? SCENES.village;
  return `<svg class="art art-scene art-scene-${SCENES[scene] ? scene : 'village'}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">${sky(s.sky)}${s.paint()}</svg>`;
}

// ---------- signpost ----------

/** Which side of the sky the sun or moon sits on in each scene, so the top sign board can point the other way. */
const SKY_LIGHT: Record<string, 'left' | 'right'> = {
  village: 'right', crossroads: 'left', garden: 'right', bazaar: 'right', riverside: 'left', city: 'left',
};
export function skyLightSide(scene: string): 'left' | 'right' | null {
  return SKY_LIGHT[scene] ?? null;
}

/** The wooden post the sign boards hang on, with a grassy mound at its foot. */
export function signpostArt(height = 220): string {
  const body = P(cut([[25, 22], [35, 22], [36, 214], [24, 214]], 1, 0.6), mustard)
    + S('M28 40v40M31 110v30M28 160v30', 'rgba(43,33,24,.35)', 1.6)
    + P('M21 22 30 10 39 22Z', red, 2.6)
    + P('M2 226C6 210 18 206 30 206S54 210 58 226Z', jade)
    + S('M10 214l2-6 2 5M46 214l2-6 2 5', jadeTint, 2);
  return wrap('art-signpost', 60, 228, Math.round((height * 60) / 228), body, ' preserveAspectRatio="xMidYMax meet"');
}

/** A sign board pointing left or right; stretches to fill its button. */
export function signBoardArt(dir: 'left' | 'right', fill: string = paper): string {
  const pts: Pt[] = dir === 'right'
    ? [[4, 6], [172, 4], [196, 30], [172, 56], [4, 54]]
    : [[28, 4], [196, 6], [196, 54], [28, 56], [4, 30]];
  const nails = dir === 'right' ? [14, 158] : [42, 186];
  return `<svg class="art art-sign" viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">`
    + `<path d="${cut(pts, dir === 'right' ? 2 : 3, 0.8)}" fill="${fill}" stroke="${ink}" stroke-width="3" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`
    + nails.map(x => `<circle cx="${x}" cy="30" r="3" fill="${ink}"/>`).join('')
    + '</svg>';
}

// ---------- rope bridge ----------

/** A wooden plank for a tone choice; stretches to fill its button. */
export function plankArt(fill: string = mustardTint, seed = 0): string {
  return `<svg class="art art-plank" viewBox="0 0 160 60" preserveAspectRatio="none" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">`
    + `<path d="${cut([[4, 8], [156, 4], [157, 52], [3, 56]], seed + 4, 1)}" fill="${fill}" stroke="${ink}" stroke-width="3" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`
    + `<path d="M18 20c30-3 60 2 96-2M30 42c24 2 60-2 104 1" fill="none" stroke="rgba(43,33,24,.28)" stroke-width="2" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`
    + `<circle cx="12" cy="30" r="3" fill="${ink}"/><circle cx="148" cy="30" r="3" fill="${ink}"/></svg>`;
}

/** A small walking traveller (conical hat, pack) whose feet are at (x, y). */
function walker(x: number, y: number): string {
  return `<g transform="translate(${f(x)} ${f(y)})">`
    + P('M-6 0 -4 -14H4L6 0', dusk, 2.2)
    + P('M-9-24c0-6 18-6 18 0v12h-18Z', jade, 2.2)
    + P('M3-22h7v10H3Z', mustard, 2)
    + P(blob(0, -30, 5.2, 5.4, 2, 0.02, 10), '#efc59c', 2.2)
    + P('M-11-31 0-41 11-31Z', mustardTint, 2.2)
    + '</g>';
}

/**
 * A rope bridge across a gorge in the colours of `scene`, `steps` sections long,
 * with the traveller after `done` of them.
 */
export function bridgeArt(scene: string, done: number, steps = 3): string {
  const s = SCENES[scene] ?? SCENES.village;
  const x1 = 62, x2 = 298, dy = 112, sag = 22;
  const deck = (t: number): Pt => [x1 + (x2 - x1) * t, dy + 4 * sag * t * (1 - t)];
  const n = steps * 4;
  let planks = '';
  for (let i = 0; i < n; i++) {
    const [px, py] = deck((i + 0.5) / n);
    const crossed = i < done * 4;
    planks += P(cut([[px - 7, py - 3], [px + 7, py - 3], [px + 7, py + 5], [px - 7, py + 5]], i, 0.5), crossed ? mustard : paperDeep, 2.2);
  }
  let hangers = '';
  for (let i = 1; i < n; i++) {
    const [hx, hy] = deck(i / n);
    hangers += `M${f(hx)} ${f(hy)}L${f(hx)} ${f(hy - 24 + 0 * i)}`;
  }
  const rail = (o: number) => `M${x1} ${dy - 26 + o}Q${(x1 + x2) / 2} ${dy - 26 + sag * 2 + o} ${x2} ${dy - 26 + o}`;
  const [wx, wy] = deck(Math.min(steps, done) / steps * 0.94 + 0.03);
  const body = sky(s.sky)
    + hills(82, 14, s.far, 21)
    + water(168)
    + P(`M-20 ${H + 20}V108C10 104 40 106 ${x1 + 6} 112L${x1 - 6} 150C${x1 - 14} 170 ${x1 - 4} 186 ${x1 - 16} ${H + 20}Z`, jade)
    + P(`M${W + 20} ${H + 20}V108C350 104 320 106 ${x2 - 6} 112L${x2 + 6} 150C${x2 + 14} 170 ${x2 + 4} 186 ${x2 + 16} ${H + 20}Z`, jade)
    + tufts([[20, 112], [340, 112]], jadeTint)
    + S(hangers, ink, 1.6)
    + S(`M${x1} ${dy}Q${(x1 + x2) / 2} ${dy + sag * 2} ${x2} ${dy}`, ink, 2.4)
    + planks
    + S(rail(0), ink, 2.6)
    + [x1, x2].map(x => P(cut([[x - 4, dy + 6], [x - 4, dy - 32], [x + 4, dy - 32], [x + 4, dy + 6]], x, 0.4), mustard, 2.6)).join('')
    + walker(wx, wy - 2);
  return `<svg class="art art-bridge" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
}

// ---------- figures ----------

/** A conical straw hat and a pack strap over a customer figure: the traveller (you). */
export function travellerArt(size = 100): string {
  const base = customerArt(0, 'calm', 100);
  const body = base
    + P('M22 34.6C34 24 42 14 50 8.6 58 14 66 24 78 34.6c-8 3.4-48 3.4-56 0Z', mustardTint, 3)
    + S('M36 31.4 50 10M64 31.4 50 10M50 10v24', 'rgba(43,33,24,.35)', 1.6)
    + S('M30 36c6 8 4 16 4 20M70 36c-6 8-4 16-4 20', ink, 1.4)
    + P('M26 80c2-4 6-6 10-6l-4 27H22Z', mustard, 2.6) + P('M74 80c-2-4-6-6-10-6l4 27h10Z', mustard, 2.6);
  return wrap('art-traveller', 100, 100, size, body);
}

/** A villager; `holding` puts a wrapped gift in their hands. */
export function villagerArt(seed: number, size = 100, holding = false): string {
  const base = customerArt(seed, 'calm', 100);
  const gift = holding
    ? P(cut([[34, 76], [66, 76], [66, 99], [34, 99]], seed, 0.6), red, 2.8)
      + S('M50 76V99M34 86H66', mustard, 3.4)
      + P('M50 76c-6-8-14-6-12-1s10 2 12 1Zm0 0c6-8 14-6 12-1s-10 2-12 1Z', mustard, 2.2)
      + P(blob(31, 88, 5, 5, 1), '#efc59c', 2.4) + P(blob(69, 88, 5, 5, 2), '#efc59c', 2.4)
    : '';
  return wrap('art-villager', 100, 100, size, base + gift);
}

// ---------- gate ----------

/** A city gate (paifang with doors); `open` from 0 (shut) to 1 (wide open). */
export function gateArt(open = 0, size = 220): string {
  const o = Math.max(0, Math.min(1, open));
  const leaf = 34 * (1 - o * 0.85);
  const studs = (x: number, w: number) => [0, 1, 2].map(r => [0, 1].map(c =>
    `<circle cx="${f(x + w * (0.3 + c * 0.4))}" cy="${66 + r * 18}" r="2" fill="${mustard}" stroke="${ink}" stroke-width="1"/>`).join('')).join('');
  const body = P(cut([[44, 126], [44, 56], [156, 56], [156, 126]], 1), '#2e4468', 2.6)
    + F('M44 106h112v20H44Z', 'rgba(255,248,238,.15)')
    + P(cut([[64, 126], [64, 56], [64 + leaf, 56], [64 + leaf, 126]], 2, 0.4), red, 2.6) + studs(64, leaf)
    + P(cut([[136 - leaf, 126], [136 - leaf, 56], [136, 56], [136, 126]], 3, 0.4), red, 2.6) + studs(136 - leaf, leaf)
    + P(cut([[30, 130], [30, 44], [46, 44], [46, 130]], 4, 0.5), red) + P(cut([[154, 130], [154, 44], [170, 44], [170, 130]], 5, 0.5), red)
    + P(cut([[22, 136], [22, 128], [54, 128], [54, 136]], 6, 0.4), paperDeep, 2.6) + P(cut([[146, 136], [146, 128], [178, 128], [178, 136]], 7, 0.4), paperDeep, 2.6)
    + P(cut([[20, 50], [20, 40], [180, 40], [180, 50]], 8, 0.4), mustard, 2.8)
    + roof(26, 40, 148, 20, dusk, 9)
    + P(cut([[78, 54], [78, 34], [122, 34], [122, 54]], 10, 0.4), mustardTint, 2.6)
    + `<text x="100" y="49.5" font-size="14" font-weight="800" fill="${red}" text-anchor="middle">城门</text>`;
  return wrap('art-gate', 200, 140, size, body);
}

// ---------- map ----------

export type NodeState = 'locked' | 'open' | 'current' | 'completed';

/** The disc for a stage on the map; the stage number (or lock) is laid over it as HTML. */
export function mapNodeArt(state: NodeState, size = 64): string {
  const fill = { locked: paperDeep, open: paper, current: red, completed: jade }[state];
  const disc = P(blob(32, 34, 25, 24, state.length, 0.03, 14), fill, 3);
  const extra = state === 'locked'
    ? `<path d="${blob(32, 34, 19, 18, 1, 0.03, 14)}" fill="none" stroke="${PALE.ink}" stroke-width="1.8" stroke-dasharray="4 4"/>`
    : state === 'current'
      ? `<path d="${blob(32, 34, 19, 18, 1, 0.03, 14)}" fill="none" stroke="${mustard}" stroke-width="2.4"/>`
      : state === 'completed'
        ? `<path d="${blob(32, 34, 19, 18, 1, 0.03, 14)}" fill="none" stroke="${jadeTint}" stroke-width="2.4"/>`
        : `<path d="${blob(32, 34, 19, 18, 1, 0.03, 14)}" fill="none" stroke="${mustard}" stroke-width="2.4" stroke-dasharray="5 4"/>`;
  return wrap(`art-node art-node-${state}`, 64, 64, size, F(blob(32, 38, 25, 23, 5, 0.03, 14), 'rgba(43,33,24,.25)') + disc + extra);
}

/** A little pennant flag planted beside the current stage. */
export function pennantArt(size = 30): string {
  return wrap('art-pennant', 30, 40, size, S('M7 38V4', ink, 3) + P('M8 5c8-2 12 3 20 1-3 5-3 9 0 14-8 2-12-3-20-1Z', mustard, 2.6));
}

/**
 * The map's road and scenery for nodes at `pts` (in a `w` x `h` box), stage 1 first.
 * Scenery is scattered on the side of the road away from each stage's label.
 */
export function mapArt(w: number, h: number, pts: Pt[]): string {
  const road = smooth([[pts[0][0], h + 30], ...pts, [pts[pts.length - 1][0], -30]], false);
  let scenery = '';
  pts.forEach(([x, y], i) => {
    if (i === pts.length - 1) return;
    const [nx, ny] = pts[i + 1];
    const my = (y + ny) / 2, left = x < w / 2;
    const sx = left ? w - 34 - (i % 3) * 8 : 34 + (i % 3) * 8;
    const kind = i % 4;
    scenery += kind === 0 ? tree(sx, my + 10, 0.55, 'pine') + tree(sx + 18, my + 16, 0.45, 'pine')
      : kind === 1 ? P(`M${sx - 30} ${my + 14}Q${sx} ${my - 20} ${sx + 30} ${my + 14}Z`, jadeTint, 2.4) + tufts([[sx, my + 12]])
        : kind === 2 ? house(sx - 16, my + 14, 32, 18, { roof: i % 8 === 2 ? red : dusk, windows: 'none' })
          : tree(sx, my + 14, 0.5, 'round');
    const cx = (x + nx) / 2 + (left ? -1 : 1) * 4;
    scenery += S(`M${cx - 70} ${my + 34}q4-3 8 0t8 0`, 'rgba(63,143,123,.45)', 2);
  });
  const body = `<rect width="${w}" height="${h}" fill="${PALE.jade}"/>`
    + F(`M0 ${h * 0.55}C${w * 0.3} ${h * 0.5} ${w * 0.6} ${h * 0.6} ${w} ${h * 0.52}V${h}H0Z`, jadeTint, 0.45)
    + F(`M0 ${h * 0.18}C${w * 0.4} ${h * 0.14} ${w * 0.7} ${h * 0.24} ${w} ${h * 0.16}V${h * 0.34}C${w * 0.6} ${h * 0.4} ${w * 0.3} ${h * 0.3} 0 ${h * 0.36}Z`, PALE.mustard, 0.7)
    + scenery
    + S(road, ink, 22) + S(road, mustardTint, 16)
    + `<path d="${road}" fill="none" stroke="${paper}" stroke-width="2.4" stroke-dasharray="8 10" stroke-linecap="round"/>`;
  return `<svg class="art art-map" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
}

/** Card colours for word cards that have no picture, picked per card. */
export const CARD_COLOURS = [paper, PALE.mustard, PALE.jade, PALE.red] as const;
