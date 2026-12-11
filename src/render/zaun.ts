import { px, screenX, screenY, type Cam } from './draw';
import { mulberry32, range } from './random';
import { archWindow, disc, dome, girderBridge, line, mansard, onion, ring } from './shapes';
import { H, W, ZONE } from './world';

export type ZaunKind = 'tenement' | 'bulb' | 'stack' | 'clock';
type LinkKind = 'girder' | 'pipe' | 'cable';

/** A Zaun building. x/w/gap are in pixels of its own layer; altitudes in meters. */
export interface ZaunBuilding {
  x: number;
  w: number;
  gap: number;
  a0: number;
  a1: number;
  kind: ZaunKind;
  seed: number;
  link: { kind: LinkKind; alt: number } | null;
}

export interface ZaunPalette {
  body: string;
  bodyHi: string;
  bodyLo: string;
  roof: string;
  roofHi: string;
  rust: string;
  glass: string;   // unlit glass
  bulb: string;    // greenhouse glass glow
  lit: string;     // green window light
  lit2: string;    // amber window light
  detail: boolean; // false for distant silhouettes
}

export const ZAUN_NEAR: ZaunPalette = {
  body: '#23262a',
  bodyHi: '#3d4540',
  bodyLo: '#16181b',
  roof: '#2c3236',
  roofHi: '#4c5a58',
  rust: '#6e4a30',
  glass: '#1a2622',
  bulb: '#3f8f62',
  lit: '#8cffaa',
  lit2: '#ffb04e',
  detail: true,
};

/** Flat silhouette palette for distant layers. */
export function zaunSilhouette(body: string, edge: string, lit: string, bulb: string): ZaunPalette {
  return { body, bodyHi: edge, bodyLo: body, roof: body, roofHi: edge, rust: body, glass: body, bulb, lit, lit2: lit, detail: false };
}

/** Generator for one layer's strip of Zaun buildings. */
export function makeZaun(r: () => number, x: number): { item: ZaunBuilding; next: number } {
  const k = r();
  const kind: ZaunKind = k < 0.42 ? 'tenement' : k < 0.64 ? 'bulb' : k < 0.82 ? 'stack' : 'clock';
  const w = Math.round(kind === 'clock' ? range(r, 22, 34) : kind === 'bulb' ? range(r, 26, 40) : range(r, 34, 66));
  const gap = Math.round(range(r, 14, 56));
  const reach = kind === 'tenement' && r() < 0.35;
  const a1 = reach ? ZONE.bridge : range(r, 520, 980);
  const lk = r();
  const link: ZaunBuilding['link'] = lk < 0.3 ? { kind: 'girder', alt: range(r, 420, a1 - 60) }
    : lk < 0.5 ? { kind: 'pipe', alt: range(r, 380, a1 - 40) }
      : lk < 0.75 ? { kind: 'cable', alt: range(r, 400, a1 - 30) } : null;
  return {
    item: { x, w, gap, a0: ZONE.sewerTop - 10, a1, kind, seed: Math.floor(r() * 1e9), link },
    next: x + w + gap,
  };
}

/** Smoke vents (screen coords) are reported through `vent` so the scene can puff them. */
export type Vent = (sx: number, sy: number) => void;

export function drawZaun(
  ctx: CanvasRenderingContext2D, b: ZaunBuilding, cam: Cam, f: number, p: ZaunPalette, t: number, vent?: Vent,
): void {
  const sx = screenX(b.x, cam, f);
  const sw = b.w * f;
  const gap = b.gap * f;
  if (sx > W + 10 || sx + sw + gap < -10) return;
  const top = screenY(b.a1, cam, f);
  const bottom = screenY(b.a0, cam, f);
  if (bottom < -40 || top > H + 20) return;
  const r = mulberry32(b.seed);

  switch (b.kind) {
    case 'tenement': drawTenement(ctx, r, sx, sw, top, bottom, p, t, vent); break;
    case 'bulb': drawBulbTower(ctx, r, sx, sw, top, bottom, p, t); break;
    case 'stack': drawStack(ctx, r, sx, sw, top, bottom, p, t, vent); break;
    case 'clock': drawClockTower(ctx, r, sx, sw, top, bottom, p, t); break;
  }

  if (b.link) {
    const y = screenY(b.link.alt, cam, f);
    if (y > -10 && y < 190) drawLink(ctx, b.link.kind, sx + sw, sx + sw + gap, y, p, t, b.seed, f);
  }
}

// ------------------------------------------------------------------ pieces

type WindowStyle = 'small' | 'tall' | 'round' | 'none';

function windows(
  ctx: CanvasRenderingContext2D, r: () => number, x: number, w: number, y0: number, y1: number,
  p: ZaunPalette, t: number, rowStep = 9, colStep = 6, style: WindowStyle = 'small',
): void {
  if (style === 'none') return;
  const ww = style === 'tall' ? 4 : 3;
  const wh = style === 'tall' ? 10 : style === 'round' ? 3 : 5;
  for (let y = y0 + 3; y < y1 - wh - 1; y += rowStep) {
    for (let wx = x + 3; wx < x + w - ww - 1; wx += colStep) {
      const v = r();
      if (!p.detail) {
        if (v < 0.18) px(ctx, wx, y + 2, 1, 2, v < 0.04 ? p.lit2 : p.lit);
        continue;
      }
      if (v > 0.8) continue; // boarded up / missing
      const lit = v < 0.34 && Math.sin(t * 2.3 + v * 90) > -0.8;
      const c = lit ? (v < 0.09 ? p.lit2 : p.lit) : p.glass;
      if (style === 'round') {
        px(ctx, wx, y, 3, 3, p.bodyHi);
        px(ctx, wx + 1, y + 1, 1, 1, c);
        px(ctx, wx, y + 1, 3, 1, c);
        px(ctx, wx + 1, y, 1, 3, c);
      } else {
        archWindow(ctx, wx, y, ww, wh, c);
        if (style === 'tall') px(ctx, wx, y + 5, ww, 1, p.body); // leaded transom
      }
    }
  }
}

function drawTenement(
  ctx: CanvasRenderingContext2D, r: () => number, x: number, w: number, top: number, bottom: number,
  p: ZaunPalette, t: number, vent?: Vent,
): void {
  // Many short, crooked storeys stacked on each other, each with its own roof.
  const storeyPx = p.detail ? 26 : 20;
  let y1 = bottom;
  let cx = x + w / 2;
  let tw = w;
  const styles: WindowStyle[] = ['small', 'small', 'tall', 'round', 'none'];
  // `r` decides the shape only, in a fixed order; each storey's details come
  // from its own seed, so storeys scrolling in and out never change the shape.
  const detailSeed = Math.floor(r() * 1e9);
  for (let i = 0; i < 40 && y1 > top + 6; i++) {
    const th = Math.min(y1 - top, Math.round(range(r, storeyPx * 0.8, storeyPx * 2.2)));
    if (th < 6) break;
    const y0 = y1 - th;
    const left = cx - tw / 2;
    const style = styles[Math.floor(r() * styles.length)];
    const rh = Math.max(3, Math.round(tw * 0.18));
    const shift = range(r, -4, 4);
    const grow = range(r, -8, 8);

    if (y0 < 200 && y1 > -20) {
      const d = mulberry32(detailSeed + i * 7919);
      px(ctx, left, y0, tw, th, i % 2 && p.detail ? '#282a2c' : p.body);
      px(ctx, left + tw - 1, y0, 1, th, p.bodyHi);
      px(ctx, left, y0, 1, th, p.bodyLo);
      windows(ctx, d, left, tw, y0 + 2, y1, p, t, style === 'tall' ? 14 : 9, style === 'tall' ? 8 : 6, style);
      if (p.detail && style === 'none') {
        // a painted shop sign instead of windows
        const sw = Math.min(tw - 6, 14);
        px(ctx, cx - sw / 2, y0 + th / 2 - 2, sw, 5, p.rust);
        px(ctx, cx - sw / 2 + 2, y0 + th / 2, sw - 4, 1, Math.sin(t * 2 + x) > -0.5 ? p.lit2 : p.rust);
      }
      if (p.detail && d() < 0.5) {
        // balcony with railing on one side
        const by = y1 - range(d, 8, Math.max(9, th - 8));
        const side = d() < 0.5 ? left - 4 : left + tw;
        px(ctx, side, by, 4, 1, p.bodyHi);
        for (let k = 0; k < 4; k += 2) px(ctx, side + k, by - 2, 1, 2, p.bodyHi);
      }
      if (p.detail && d() < 0.4) {
        // drain pipe down the wall
        const pxx = left + (d() < 0.5 ? 1 : tw - 3);
        px(ctx, pxx, y0, 2, th, p.rust);
        for (let yy = y0 + 4; yy < y1; yy += 10) px(ctx, pxx - 1, yy, 4, 1, p.bodyHi);
      }
      // mansard roof overhanging this storey, with dormer windows
      mansard(ctx, cx, y0, tw / 2 + 2, rh, p.roof);
      px(ctx, cx - tw / 2 - 2, y0 - 1, tw + 4, 1, p.roofHi);
      if (p.detail) {
        for (let dx = -tw / 2 + 5; dx < tw / 2 - 4; dx += 8) px(ctx, cx + dx, y0 - rh + 2, 2, 2, d() < 0.4 ? p.lit2 : p.glass);
      }
    }
    // next storey: shift and resize irregularly (Zaun grows top-heavy and crooked)
    y1 = y0 - rh;
    cx += shift;
    tw = Math.max(14, Math.min(w + 8, tw + grow));
  }
  // chimney pots on the roof
  const pots = 1 + Math.floor(r() * 3);
  for (let i = 0; i < pots; i++) {
    const cx2 = cx + range(r, -tw / 3, tw / 3);
    const ch = range(r, 5, 10);
    px(ctx, cx2, y1 - ch, 3, ch, p.rust);
    px(ctx, cx2 - 1, y1 - ch, 5, 1, p.bodyHi);
    vent?.(cx2 + 1.5, y1 - ch);
  }
}

function drawBulbTower(
  ctx: CanvasRenderingContext2D, r: () => number, x: number, w: number, top: number, bottom: number,
  p: ZaunPalette, t: number,
): void {
  const cx = x + w / 2;
  const bulbR = w / 2;
  const bulbH = Math.round(w * 1.05);
  const shaftW = Math.max(6, Math.round(w * 0.46));
  const bulbBase = top + bulbH;
  px(ctx, cx - shaftW / 2, bulbBase, shaftW, bottom - bulbBase, p.body);
  px(ctx, cx + shaftW / 2 - 1, bulbBase, 1, bottom - bulbBase, p.bodyHi);
  for (let y = bulbBase + 10; y < bottom; y += 14) px(ctx, cx - shaftW / 2 - 1, y, shaftW + 2, 2, p.bodyHi);
  windows(ctx, r, cx - shaftW / 2, shaftW, bulbBase + 4, bottom, p, t, 14, 6);

  // a riveted tank half way down, sometimes
  if (r() < 0.5) {
    const ty = bulbBase + (bottom - bulbBase) * range(r, 0.3, 0.6);
    const tr = Math.round(w * 0.32);
    disc(ctx, cx, ty, tr, p.rust);
    if (p.detail) for (let a = 0; a < 6.28; a += 0.8) px(ctx, cx + Math.cos(a) * (tr - 1), ty + Math.sin(a) * (tr - 1), 1, 1, p.bodyHi);
  }

  // greenhouse bulb: glowing glass with iron ribs
  px(ctx, cx - bulbR + 1, bulbBase - 1, bulbR * 2 - 2, 2, p.body);
  onion(ctx, cx, bulbBase - 1, bulbR, bulbH - 2, p.bulb);
  if (p.detail) {
    const glow = 0.5 + 0.5 * Math.sin(t * 1.3 + x);
    for (let dy = 2; dy < bulbH - 6; dy += 4) {
      // a few lit panes inside the glass
      const yy = bulbBase - 1 - dy;
      px(ctx, cx - 2 + ((dy * 7) % 5) - 2, yy, 2, 2, glow > 0.3 ? p.lit : p.bulb);
    }
    for (let dy = 0; dy < bulbH - 2; dy++) {
      const tt = dy / (bulbH - 2);
      const hw = bulbR * Math.sin(Math.PI * Math.min(1, tt * 0.75 + 0.25)) * (1 - tt) ** 0.35;
      const yy = bulbBase - 2 - dy;
      px(ctx, cx - hw, yy, 1, 1, p.body);
      px(ctx, cx + hw - 1, yy, 1, 1, p.body);
      px(ctx, cx - hw * 0.45, yy, 1, 1, p.body);
      px(ctx, cx + hw * 0.45, yy, 1, 1, p.body);
      if (dy % 6 === 3) px(ctx, cx - hw, yy, hw * 2, 1, p.body);
    }
  }
  // finial and lamp
  px(ctx, cx - 0.5, top - 6, 1, 7, p.body);
  px(ctx, cx - 1, top - 8, 2, 2, p.lit);
}

function drawStack(
  ctx: CanvasRenderingContext2D, r: () => number, x: number, w: number, top: number, bottom: number,
  p: ZaunPalette, t: number, vent?: Vent,
): void {
  const baseTop = top + (bottom - top) * range(r, 0.45, 0.6);
  px(ctx, x, baseTop, w, bottom - baseTop, p.body);
  px(ctx, x + w - 1, baseTop, 1, bottom - baseTop, p.bodyHi);
  // saw-tooth factory roof
  for (let i = 0; i < w; i += 8) {
    for (let k = 0; k < 6; k++) px(ctx, x + i + k, baseTop - k * 0.8 - 1, 1, k * 0.8 + 1, p.roof);
    px(ctx, x + i + 6, baseTop - 5, 2, 5, p.detail ? p.lit2 : p.roof);
  }
  // big furnace windows
  if (p.detail) {
    for (let wx = x + 4; wx < x + w - 8; wx += 10) {
      const glow = Math.sin(t * 3 + wx) > -0.6 ? p.lit2 : p.rust;
      archWindow(ctx, wx, baseTop + 8, 6, 12, glow);
      px(ctx, wx + 3, baseTop + 8, 1, 12, p.body);
    }
  } else {
    windows(ctx, r, x, w, baseTop, bottom, p, t);
  }
  windows(ctx, r, x, w, baseTop + 24, bottom, p, t, 10, 7);
  // chimneys
  const n = 2 + Math.floor(r() * 2);
  for (let i = 0; i < n; i++) {
    const cw = Math.max(3, Math.round(w * 0.12));
    const cx = x + (w * (i + 0.5)) / n - cw / 2 + range(r, -2, 2);
    const ctop = top + range(r, 0, (baseTop - top) * 0.4);
    px(ctx, cx, ctop, cw, baseTop - ctop, p.rust);
    px(ctx, cx - 1, ctop, cw + 2, 2, p.bodyHi);
    for (let y = ctop + 8; y < baseTop; y += 9) px(ctx, cx, y, cw, 1, p.bodyLo);
    vent?.(cx + cw / 2, ctop);
  }
  // a domed tank on the roof
  if (r() < 0.6) {
    const tw = Math.round(w * 0.28);
    const tx = x + w - tw - 3;
    const th = Math.round(tw * 0.8);
    px(ctx, tx, baseTop - th, tw, th, p.rust);
    dome(ctx, tx + tw / 2, baseTop - th, tw / 2, tw / 3, p.rust);
    if (p.detail) for (let y = baseTop - th + 3; y < baseTop; y += 4) px(ctx, tx, y, tw, 1, p.bodyLo);
  }
}

function drawClockTower(
  ctx: CanvasRenderingContext2D, r: () => number, x: number, w: number, top: number, bottom: number,
  p: ZaunPalette, t: number,
): void {
  const cx = x + w / 2;
  const tw = Math.max(8, Math.round(w * 0.7));
  const crownH = Math.round(w * 0.7);
  const bodyTop = top + crownH;
  px(ctx, cx - tw / 2, bodyTop, tw, bottom - bodyTop, p.body);
  px(ctx, cx + tw / 2 - 1, bodyTop, 1, bottom - bodyTop, p.bodyHi);
  // flared cornice
  px(ctx, cx - tw / 2 - 2, bodyTop, tw + 4, 2, p.bodyHi);
  windows(ctx, r, cx - tw / 2, tw, bodyTop + 22, bottom, p, t, 11, 6);
  // clock face
  const cr = Math.max(3, Math.round(tw * 0.32));
  const cy = bodyTop + cr + 4;
  disc(ctx, cx, cy, cr, p.detail ? p.lit2 : p.lit);
  if (p.detail) {
    ring(ctx, cx, cy, cr, p.bodyHi);
    const a = t * 0.3;
    line(ctx, cx, cy, cx + Math.cos(a) * (cr - 1), cy + Math.sin(a) * (cr - 1), p.body);
    line(ctx, cx, cy, cx, cy - cr * 0.6, p.body);
  }
  // open iron crown: ribs meeting at a finial
  const ribs = 4;
  for (let i = 0; i <= ribs; i++) {
    const bx = cx - tw / 2 + (tw * i) / ribs;
    line(ctx, bx, bodyTop, cx + (bx - cx) * 0.25, top + 2, p.bodyHi);
  }
  dome(ctx, cx, bodyTop, tw / 2, 3, p.roof);
  px(ctx, cx - 0.5, top - 5, 1, 7, p.bodyHi);
  px(ctx, cx - 1, top - 6, 2, 2, p.lit);
}

function drawLink(
  ctx: CanvasRenderingContext2D, kind: LinkKind, x0: number, x1: number, y: number,
  p: ZaunPalette, t: number, seed: number, f: number,
): void {
  const span = x1 - x0;
  if (span < 3) return;
  switch (kind) {
    case 'girder':
      girderBridge(ctx, x0, x1, y, Math.max(3, span * 0.35), p.body, p.bodyHi);
      if (p.detail) {
        // lamps hanging under the deck
        for (let i = span * 0.25; i < span; i += span * 0.5) {
          px(ctx, x0 + i, y + 2, 1, 3, p.body);
          px(ctx, x0 + i - 1, y + 5, 3, 2, Math.sin(t * 3 + i) > -0.85 ? p.lit : p.glass);
        }
      }
      break;
    case 'pipe': {
      const th = Math.max(2, Math.round(4 * f));
      px(ctx, x0, y, span, th, p.rust);
      px(ctx, x0, y, span, 1, p.bodyHi);
      if (p.detail) for (let i = 6; i < span; i += 12) px(ctx, x0 + i, y - 1, 2, th + 2, p.bodyHi);
      break;
    }
    case 'cable': {
      const sag = Math.min(8, span * 0.12);
      const at = (i: number) => y + sag * (1 - ((i - span / 2) / (span / 2)) ** 2);
      for (let i = 0; i < span; i++) px(ctx, x0 + i, at(i), 1, 1, p.bodyLo === p.body ? p.body : '#0e1210');
      if (p.detail) {
        const r = mulberry32(seed + 7);
        for (let i = 4; i < span - 3; i += 7) {
          const v = r();
          if (v < 0.35) {
            px(ctx, x0 + i, at(i) + 1, 1, 2, '#0e1210');
            px(ctx, x0 + i - 1, at(i) + 3, 3, 2, v < 0.1 ? p.lit2 : p.lit);
          } else if (v < 0.6) {
            const cloth = ['#5a4a3a', '#3e5a52', '#6a3a3a', '#4a4a5a'][Math.floor(r() * 4)];
            px(ctx, x0 + i - 1 + Math.round(Math.sin(t * 1.5 + i) * 0.6), at(i) + 1, 4, 5, cloth);
          }
        }
      }
      break;
    }
  }
}
