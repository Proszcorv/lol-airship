import { px, screenX, screenY, type Cam } from './draw';
import { mulberry32, range } from './random';
import { H, W } from './world';
import { arcadeBridge, archWindow, disc, ellipse, gable, hrow, line, ring } from './shapes';

export type PilKind = 'townhouse' | 'hall' | 'tower' | 'spire';
type LinkKind = 'arcade' | 'bunting';

/** A Piltover building. x/w/gap are in pixels of its own layer; altitudes in meters. */
export interface PilBuilding {
  x: number;
  w: number;
  gap: number;
  a0: number;
  a1: number;
  kind: PilKind;
  seed: number;
  link: { kind: LinkKind; alt: number } | null;
}

export interface PilPalette {
  stone: string;
  stoneHi: string;
  stoneLo: string;
  terra: string;
  terraLo: string;
  roof: string;
  roofLo: string;
  roofHi: string;
  gold: string;
  goldHi: string;
  glass: string;
  glassHi: string;
  lit: string;
  banner: string;
  detail: boolean;
}

export const PIL_NEAR: PilPalette = {
  stone: '#c6a982',
  stoneHi: '#e4cfa6',
  stoneLo: '#97795a',
  terra: '#c27c5c',
  terraLo: '#995a44',
  roof: '#a24e2e',
  roofLo: '#7a3820',
  roofHi: '#c8703f',
  gold: '#d6a548',
  goldHi: '#f3d37c',
  glass: '#4f6680',
  glassHi: '#9cc2da',
  lit: '#ffd98a',
  banner: '#9e2f2c',
  detail: true,
};

/** Flat silhouette palette for distant layers. */
export function pilSilhouette(body: string, edge: string, lit: string): PilPalette {
  return {
    stone: body, stoneHi: edge, stoneLo: body, terra: body, terraLo: body, roof: body, roofLo: body, roofHi: edge,
    gold: edge, goldHi: edge, glass: body, glassHi: edge, lit, banner: body, detail: false,
  };
}

export function makePiltover(ground: number) {
  return (r: () => number, x: number): { item: PilBuilding; next: number } => {
    const k = r();
    const kind: PilKind = k < 0.4 ? 'townhouse' : k < 0.58 ? 'hall' : k < 0.82 ? 'tower' : 'spire';
    const w = Math.round(
      kind === 'hall' ? range(r, 52, 84) : kind === 'townhouse' ? range(r, 30, 54) : kind === 'tower' ? range(r, 20, 30) : range(r, 16, 24),
    );
    const a1 = kind === 'townhouse' ? range(r, 1150, 1380)
      : kind === 'hall' ? range(r, 1130, 1280)
        : kind === 'tower' ? range(r, 1320, 1660) : range(r, 1400, 1760);
    const gap = Math.round(range(r, 6, 34));
    const lk = r();
    const link: PilBuilding['link'] = lk < 0.25 ? { kind: 'arcade', alt: range(r, ground + 60, Math.min(a1, 1260) - 30) }
      : lk < 0.45 ? { kind: 'bunting', alt: range(r, ground + 80, Math.min(a1, 1300) - 20) } : null;
    return { item: { x, w, gap, a0: ground, a1, kind, seed: Math.floor(r() * 1e9), link }, next: x + w + gap };
  };
}

export function drawPiltover(ctx: CanvasRenderingContext2D, b: PilBuilding, cam: Cam, f: number, p: PilPalette, t: number): void {
  const sx = screenX(b.x, cam, f);
  const sw = b.w * f;
  const gap = b.gap * f;
  if (sx > W + 10 || sx + sw + gap < -10) return;
  const top = screenY(b.a1, cam, f);
  const bottom = screenY(b.a0, cam, f);
  if (bottom < -40 || top > H + 20) return;
  const r = mulberry32(b.seed);

  switch (b.kind) {
    case 'townhouse': drawTownhouse(ctx, r, sx, sw, top, bottom, p, t); break;
    case 'hall': drawHall(ctx, r, sx, sw, top, bottom, p, t); break;
    case 'tower': drawTower(ctx, r, sx, sw, top, bottom, p, t); break;
    case 'spire': drawSpire(ctx, r, sx, sw, top, bottom, p, t); break;
  }

  if (b.link) {
    const y = screenY(b.link.alt, cam, f);
    if (y > -10 && y < 190 && gap > 3) {
      if (b.link.kind === 'arcade') {
        arcadeBridge(ctx, sx + sw, sx + sw + gap, y, Math.max(4, Math.round(10 * f)), p.stone, p.stoneLo, p.gold);
      } else if (p.detail) {
        // festive bunting strung across the street
        const sag = Math.min(6, gap * 0.15);
        for (let i = 0; i < gap; i++) {
          const yy = y + sag * (1 - ((i - gap / 2) / (gap / 2)) ** 2);
          px(ctx, sx + sw + i, yy, 1, 1, p.stoneLo);
          if (i % 4 === 1) {
            px(ctx, sx + sw + i, yy + 1, 3, 1, i % 8 === 1 ? p.banner : p.gold);
            px(ctx, sx + sw + i + 1, yy + 2, 1, 1, i % 8 === 1 ? p.banner : p.gold);
          }
        }
      }
    }
  }
}

// ------------------------------------------------------------------ pieces

/** Gothic pointed windows with gold leading, row by row. */
function windows(
  ctx: CanvasRenderingContext2D, r: () => number, x: number, w: number, y0: number, y1: number,
  p: PilPalette, rowStep: number, colStep: number, ww: number, wh: number,
): void {
  for (let y = y0; y < y1 - wh - 2; y += rowStep) {
    if (p.detail) px(ctx, x, y - 3, w, 1, p.gold);
    for (let wx = x + 3; wx < x + w - ww - 2; wx += colStep) {
      const v = r();
      if (!p.detail) {
        if (v < 0.2) px(ctx, wx, y + 2, 1, 2, p.lit);
        continue;
      }
      archWindow(ctx, wx, y, ww, wh, v < 0.22 ? p.lit : p.glass, true);
      if (ww >= 3) px(ctx, wx + Math.floor(ww / 2), y + 2, 1, wh - 2, p.gold);
    }
  }
}

function diamond(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, c: string): void {
  for (let d = -s; d <= s; d++) hrow(ctx, cx, cy + d, s - Math.abs(d) + 0.5, c);
}

function tiledGable(ctx: CanvasRenderingContext2D, cx: number, baseY: number, hw: number, h: number, p: PilPalette): void {
  gable(ctx, cx, baseY, hw, h, p.roof);
  if (!p.detail) return;
  for (let dy = 2; dy < h; dy += 3) hrow(ctx, cx, baseY - dy - 1, hw * (1 - (dy + 1) / h), p.roofLo);
  // lit left slope edge, shaded right
  for (let dy = 0; dy < h; dy++) {
    const hw2 = hw * (1 - dy / h);
    px(ctx, cx - hw2, baseY - dy - 1, 1, 1, p.roofHi);
  }
}

function drawTownhouse(
  ctx: CanvasRenderingContext2D, r: () => number, x: number, w: number, top: number, bottom: number,
  p: PilPalette, _t: number,
): void {
  const roofH = Math.round(w * 0.6);
  const bodyTop = top + roofH;
  const terra = r() < 0.45;
  const wall = terra ? p.terra : p.stone;
  const wallLo = terra ? p.terraLo : p.stoneLo;
  px(ctx, x, bodyTop, w, bottom - bodyTop, wall);
  px(ctx, x + w - Math.max(2, Math.round(w * 0.2)), bodyTop, Math.max(2, Math.round(w * 0.2)), bottom - bodyTop, wallLo);
  px(ctx, x, bodyTop, 1, bottom - bodyTop, p.stoneHi);
  // stone quoins on the corners
  if (p.detail) for (let y = bodyTop + 2; y < bottom; y += 6) { px(ctx, x, y, 3, 3, p.stoneHi); px(ctx, x + w - 3, y + 3, 3, 3, p.stoneLo); }
  windows(ctx, r, x + 1, w - 2, bodyTop + 6, bottom, p, 13, 7, 3, 7);
  // roof
  tiledGable(ctx, x + w / 2, bodyTop, w / 2 + 2, roofH, p);
  px(ctx, x - 2, bodyTop, w + 4, 1, p.gold);
  if (p.detail) {
    diamond(ctx, x + w / 2, bodyTop - roofH * 0.35, Math.max(2, Math.round(w * 0.08)), p.gold);
    px(ctx, x + w / 2 - 0.5, bodyTop - roofH * 0.35 - 0.5, 1, 1, p.lit);
    // dormer
    if (w > 36) {
      const dx = x + w * 0.25;
      gable(ctx, dx, bodyTop - 2, 4, 5, p.roofLo);
      px(ctx, dx - 1, bodyTop - 4, 2, 3, p.glass);
    }
  }
  // chimney
  const chx = x + w * range(r, 0.6, 0.75);
  px(ctx, chx, top + roofH * 0.25, 3, roofH * 0.4, p.terraLo);
  px(ctx, chx - 1, top + roofH * 0.25, 5, 1, p.stoneHi);
}

function drawHall(
  ctx: CanvasRenderingContext2D, r: () => number, x: number, w: number, top: number, bottom: number,
  p: PilPalette, _t: number,
): void {
  const roofH = Math.round(w * 0.32);
  const bodyTop = top + roofH;
  px(ctx, x, bodyTop, w, bottom - bodyTop, p.stone);
  px(ctx, x + w - 4, bodyTop, 4, bottom - bodyTop, p.stoneLo);
  // buttresses
  for (let bx = x; bx < x + w; bx += 14) px(ctx, bx, bodyTop, 2, bottom - bodyTop, p.stoneHi);
  windows(ctx, r, x + 2, w - 4, bodyTop + 7, bottom, p, 26, 7, 4, 16);
  // rose window above the entrance
  if (p.detail) {
    const cy = bodyTop + 10;
    disc(ctx, x + w / 2, cy, 5, p.glass);
    ring(ctx, x + w / 2, cy, 5, p.gold);
    line(ctx, x + w / 2 - 5, cy, x + w / 2 + 5, cy, p.gold);
    line(ctx, x + w / 2, cy - 5, x + w / 2, cy + 5, p.gold);
  }
  // hexagonal glass roof in a gold frame
  for (let dy = 0; dy < roofH; dy++) {
    const inset = (dy / roofH) * w * 0.3;
    px(ctx, x - 1 + inset, bodyTop - dy - 1, w + 2 - inset * 2, 1, (dy & 2) && p.detail ? p.glassHi : p.glass);
  }
  if (p.detail) {
    for (let i = 0; i < w; i += 6) {
      const inset = w * 0.3;
      line(ctx, x + i, bodyTop - 1, x + inset + (i * (w - 2 * inset)) / w, top, p.gold);
    }
    for (let dy = 3; dy < roofH; dy += 4) {
      const inset = (dy / roofH) * w * 0.3;
      px(ctx, x - 1 + inset, bodyTop - dy - 1, w + 2 - inset * 2, 1, p.gold);
    }
  }
  px(ctx, x + w * 0.3, top - 1, w * 0.4, 2, p.goldHi);
  px(ctx, x - 2, bodyTop, w + 4, 2, p.gold);
  // finials
  for (const fx of [x + w * 0.3, x + w * 0.7]) gable(ctx, fx, top, 1.5, 5, p.gold);
}

function drawTower(
  ctx: CanvasRenderingContext2D, r: () => number, x: number, w: number, top: number, bottom: number,
  p: PilPalette, t: number,
): void {
  const cx = x + w / 2;
  const sphereR = Math.max(3, Math.round(w * 0.32));
  const sphere = r() < 0.6;
  const headH = sphere ? sphereR * 2 + 6 : Math.round(w * 0.9);
  const bodyTop = top + headH;
  px(ctx, x, bodyTop, w, bottom - bodyTop, p.stone);
  px(ctx, x + w - Math.round(w * 0.3), bodyTop, Math.round(w * 0.3), bottom - bodyTop, p.stoneLo);
  px(ctx, x, bodyTop, 1, bottom - bodyTop, p.stoneHi);
  windows(ctx, r, x, w, bodyTop + 22, bottom, p, 16, 7, 3, 8);
  // clock face
  const cr = Math.max(3, Math.round(w * 0.3));
  const cy = bodyTop + cr + 5;
  disc(ctx, cx, cy, cr, p.detail ? '#f3e8c8' : p.lit);
  if (p.detail) {
    ring(ctx, cx, cy, cr, p.gold);
    const a = t * 0.25;
    line(ctx, cx, cy, cx + Math.cos(a) * (cr - 1), cy + Math.sin(a) * (cr - 1), '#2a2218');
    line(ctx, cx, cy, cx + 1, cy - cr * 0.55, '#2a2218');
  }
  // crenellated parapet
  px(ctx, x - 1, bodyTop - 2, w + 2, 2, p.stoneHi);
  for (let i = 0; i < w + 2; i += 4) px(ctx, x - 1 + i, bodyTop - 5, 2, 3, p.stone);

  if (sphere) {
    // armillary sphere on a short pole
    const sy = bodyTop - 5 - sphereR - 1;
    px(ctx, cx - 0.5, sy, 1, bodyTop - 5 - sy, p.gold);
    const spin = Math.sin(t * 0.6 + x) * 0.5 + 0.5;
    ring(ctx, cx, sy, sphereR, p.gold);
    ellipse(ctx, cx, sy, sphereR, Math.max(1, sphereR * 0.35), p.goldHi);
    ellipse(ctx, cx, sy, Math.max(1, sphereR * (0.2 + 0.6 * spin)), sphereR, p.gold);
    px(ctx, cx - 0.5, sy - sphereR - 3, 1, 3, p.gold);
  } else {
    // conical turret roof
    gable(ctx, cx, bodyTop - 5, w / 2 + 1, headH - 5, p.roof);
    if (p.detail) for (let dy = 2; dy < headH - 6; dy += 3) hrow(ctx, cx, bodyTop - 6 - dy, (w / 2 + 1) * (1 - (dy + 1) / (headH - 5)), p.roofLo);
  }
  // flag
  if (p.detail && r() < 0.7) {
    const fx = sphere ? x + 1 : cx;
    const fy = sphere ? bodyTop - 14 : top - 6;
    px(ctx, fx, fy, 1, 9, p.stoneLo);
    const wave = Math.round(Math.sin(t * 4 + x) * 0.8);
    px(ctx, fx + 1, fy, 6, 3, p.banner);
    px(ctx, fx + 7, fy + 1 + wave, 2, 2, p.banner);
    px(ctx, fx + 1, fy + 3, 6, 1, p.gold);
  }
}

function drawSpire(
  ctx: CanvasRenderingContext2D, r: () => number, x: number, w: number, top: number, bottom: number,
  p: PilPalette, _t: number,
): void {
  const cx = x + w / 2;
  const spireH = Math.round(w * 2.4);
  const bodyTop = top + spireH;
  px(ctx, x, bodyTop, w, bottom - bodyTop, p.stone);
  px(ctx, x + w - Math.round(w * 0.3), bodyTop, Math.round(w * 0.3), bottom - bodyTop, p.stoneLo);
  windows(ctx, r, x, w, bodyTop + 8, bottom, p, 18, 6, 3, 10);
  px(ctx, x - 1, bodyTop - 1, w + 2, 2, p.gold);
  // corner pinnacles and the spire itself
  gable(ctx, x + 1.5, bodyTop - 1, 1.5, 8, p.stoneHi);
  gable(ctx, x + w - 1.5, bodyTop - 1, 1.5, 8, p.stoneLo);
  gable(ctx, cx, bodyTop - 1, w / 2 - 1, spireH - 1, p.roofLo);
  if (p.detail) {
    for (let dy = 0; dy < spireH - 1; dy++) px(ctx, cx - (w / 2 - 1) * (1 - dy / (spireH - 1)), bodyTop - 2 - dy, 1, 1, p.roofHi);
    for (let dy = 6; dy < spireH - 6; dy += 9) px(ctx, cx - 0.5, bodyTop - dy - 4, 1, 2, p.lit);
  }
  px(ctx, cx - 0.5, top - 4, 1, 4, p.goldHi);
}
