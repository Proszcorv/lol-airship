import { px } from './draw';

/**
 * Small pixel-art shape painters, all in screen pixels. Every shape is built
 * from 1 px rows/columns so it stays crisp at any whole-pixel scale.
 */

type Ctx = CanvasRenderingContext2D;

/** Horizontal run centered on `cx`. */
export function hrow(ctx: Ctx, cx: number, y: number, hw: number, c: string): void {
  if (hw <= 0) return;
  px(ctx, cx - hw, y, hw * 2, 1, c);
}

/** Half-ellipse dome sitting on `baseY` (rows above it). */
export function dome(ctx: Ctx, cx: number, baseY: number, r: number, h: number, c: string): void {
  for (let dy = 0; dy < h; dy++) hrow(ctx, cx, baseY - dy - 1, r * Math.sqrt(1 - (dy / h) ** 2), c);
}

/** Onion/bulb shape: widest a third of the way up, pinched to a point at the top. */
export function onion(ctx: Ctx, cx: number, baseY: number, r: number, h: number, c: string): void {
  for (let dy = 0; dy < h; dy++) {
    const t = dy / h;
    const hw = r * Math.sin(Math.PI * Math.min(1, t * 0.75 + 0.25)) * (1 - t) ** 0.35;
    hrow(ctx, cx, baseY - dy - 1, Math.max(0.5, hw), c);
  }
}

/** Filled circle. */
export function disc(ctx: Ctx, cx: number, cy: number, r: number, c: string): void {
  for (let dy = -r; dy <= r; dy++) hrow(ctx, cx, cy + dy, Math.sqrt(r * r - dy * dy), c);
}

/** 1 px circle outline. */
export function ring(ctx: Ctx, cx: number, cy: number, r: number, c: string): void {
  const steps = Math.max(12, Math.round(r * 7));
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    px(ctx, cx + Math.cos(a) * r - 0.5, cy + Math.sin(a) * r - 0.5, 1, 1, c);
  }
}

/** Ellipse outline (for the tilted rings of an armillary sphere). */
export function ellipse(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, c: string): void {
  const steps = Math.max(12, Math.round(Math.max(rx, ry) * 7));
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    px(ctx, cx + Math.cos(a) * rx - 0.5, cy + Math.sin(a) * ry - 0.5, 1, 1, c);
  }
}

/** Symmetric triangle (gable, spire) on `baseY`. */
export function gable(ctx: Ctx, cx: number, baseY: number, hw: number, h: number, c: string): void {
  for (let dy = 0; dy < h; dy++) hrow(ctx, cx, baseY - dy - 1, Math.max(0.5, hw * (1 - dy / h)), c);
}

/** Mansard roof: steep curved sides, flat-ish top. */
export function mansard(ctx: Ctx, cx: number, baseY: number, hw: number, h: number, c: string): void {
  for (let dy = 0; dy < h; dy++) {
    const t = dy / h;
    hrow(ctx, cx, baseY - dy - 1, hw * (1 - 0.45 * t * t), c);
  }
}

/** Window with a round (or pointed) top: `w` wide, `h` tall, top-left at x,y. */
export function archWindow(ctx: Ctx, x: number, y: number, w: number, h: number, c: string, pointed = false): void {
  if (w <= 2) {
    px(ctx, x, y + 1, w, h - 1, c);
    if (pointed) px(ctx, x + (w > 1 ? 0.5 : 0), y, 1, 1, c);
    else px(ctx, x, y + 1, w, 1, c);
    return;
  }
  px(ctx, x, y + 2, w, h - 2, c);
  px(ctx, x + 1, y + 1, w - 2, 1, c);
  if (pointed) px(ctx, x + Math.floor(w / 2), y, 1, 1, c);
  else px(ctx, x + 1, y + 1, w - 2, 1, c);
}

/** Straight 1 px line (Bresenham). */
export function line(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, c: string): void {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  ctx.fillStyle = c;
  for (let i = 0; i < 2000; i++) {
    ctx.fillRect(x0, y0, 1, 1);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

/**
 * Cast-iron lattice arch bridge between x0 and x1: a walkway deck at `deckY`
 * with a railing, an arch underneath and diagonal lattice in between.
 */
export function girderBridge(ctx: Ctx, x0: number, x1: number, deckY: number, rise: number, c: string, hi: string): void {
  const span = x1 - x0;
  if (span < 4) return;
  const archY = (i: number) => deckY + 2 + rise * (((i - span / 2) / (span / 2)) ** 2);
  // arch rib
  for (let i = 0; i < span; i++) px(ctx, x0 + i, archY(i), 1, 2, c);
  // lattice: zigzag between deck and arch
  for (let i = 0; i < span - 4; i += 4) {
    line(ctx, x0 + i, deckY + 2, x0 + i + 4, archY(i + 4), c);
    line(ctx, x0 + i + 4, deckY + 2, x0 + i + 4, archY(i + 4), c);
  }
  // deck and railing
  px(ctx, x0, deckY, span, 2, c);
  px(ctx, x0, deckY, span, 1, hi);
  px(ctx, x0, deckY - 4, span, 1, c);
  for (let i = 0; i < span; i += 3) px(ctx, x0 + i, deckY - 3, 1, 3, c);
}

/** Rounded stone arcade bridge (Piltover): deck with a row of arches below. */
export function arcadeBridge(ctx: Ctx, x0: number, x1: number, deckY: number, depth: number, stone: string, shade: string, trim: string): void {
  const span = x1 - x0;
  if (span < 4) return;
  px(ctx, x0, deckY, span, depth, stone);
  const n = Math.max(1, Math.round(span / 12));
  const aw = span / n;
  for (let k = 0; k < n; k++) {
    const ax = x0 + k * aw + 2;
    const w = aw - 4;
    for (let dy = 0; dy < depth - 2; dy++) {
      const t = dy / (depth - 2);
      const hw = (w / 2) * Math.sqrt(Math.min(1, t * 1.6));
      hrow(ctx, ax + w / 2, deckY + 2 + dy, hw, shade);
    }
  }
  px(ctx, x0, deckY, span, 1, trim);
  px(ctx, x0, deckY - 3, span, 1, trim);
  for (let i = 1; i < span; i += 4) px(ctx, x0 + i, deckY - 2, 1, 2, stone);
}
