import { css } from './color';
import { px, screenX, screenY, wrap, type Cam } from './draw';
import { PIL_NEAR, drawPiltover, makePiltover, pilSilhouette, type PilBuilding, type PilPalette } from './piltover';
import { mulberry32, range } from './random';
import { line } from './shapes';
import { H, PAL, SHIP_X, W, ZONE } from './world';
import { ZAUN_NEAR, drawZaun, makeZaun, zaunSilhouette, type Vent, type ZaunBuilding, type ZaunPalette } from './zaun';

/** Parallax factors of the depth layers. */
export const FAR_F = 0.3;
export const MID_F = 0.55;
const BACKWALL_F = 0.75;

/** Thickness of the dam that Piltover stands on (meters). */
export const DAM_M = 50;
/** Piltover's street level. */
export const PIL_GROUND = ZONE.bridge + DAM_M;

interface Pier {
  x: number;
  w: number;
  gap: number;
  pipe: boolean;
}

interface DamStyle {
  body: string;
  rib: string;
  accent: string;
  dark: string;
  detail: boolean;
}

interface Layer {
  f: number;
  zaun: Strip<ZaunBuilding>;
  pil: Strip<PilBuilding>;
  zp: ZaunPalette;
  pp: PilPalette;
  dam: DamStyle;
}

/**
 * An endless strip of generated items along x. Items come in order from one
 * seeded generator, so the city is the same for every player as long as the
 * camera only moves forward.
 */
class Strip<T extends { x: number; w: number }> {
  readonly items: T[] = [];
  private nextX: number;
  private readonly r: () => number;

  constructor(seed: number, startX: number, private readonly make: (r: () => number, x: number) => { item: T; next: number }) {
    this.r = mulberry32(seed);
    this.nextX = startX;
  }

  cover(from: number, to: number): void {
    while (this.nextX < to) {
      const { item, next } = this.make(this.r, this.nextX);
      this.items.push(item);
      this.nextX = next;
    }
    while (this.items.length && this.items[0].x + this.items[0].w + 300 < from) this.items.shift();
  }
}

function layer(f: number, seed: number, zp: ZaunPalette, pp: PilPalette, dam: DamStyle): Layer {
  const start = -SHIP_X / f - 200;
  return {
    f,
    zaun: new Strip(seed, start, makeZaun),
    pil: new Strip(seed + 1, start, makePiltover(PIL_GROUND)),
    zp,
    pp,
    dam,
  };
}

/** The procedurally generated vertical city, endless along x. */
export class City {
  private readonly far = layer(FAR_F, 31,
    zaunSilhouette('#2a3833', '#34463f', '#5fb07a', '#2e5442'),
    pilSilhouette('#b9ae9c', '#d3c8b2', '#f2dcaa'),
    { body: '#a29682', rib: '#b4a891', accent: '#b4a891', dark: '#8c816f', detail: false });

  private readonly mid = layer(MID_F, 41,
    zaunSilhouette('#1b2422', '#2a3833', '#7ce89a', '#2a5f45'),
    pilSilhouette('#a5937a', '#c6b493', '#ffe0a0'),
    { body: '#857460', rib: '#9a876d', accent: '#a99272', dark: '#5e5243', detail: false });

  private readonly near = layer(1, 51, ZAUN_NEAR, PIL_NEAR,
    { body: '#6c5a45', rib: '#857055', accent: '#b8955a', dark: '#382e24', detail: true });

  private readonly piers = new Strip<Pier>(13, -300, (r, x) => {
    const gap = Math.round(range(r, 90, 130));
    return { item: { x, w: 16, gap, pipe: r() < 0.5 }, next: x + 16 + gap };
  });

  /** Generate whatever the camera can see (plus a margin). Call once per frame. */
  update(cam: Cam): void {
    for (const l of [this.far, this.mid, this.near]) {
      const from = cam.x - (SHIP_X + 150) / l.f;
      const to = cam.x + (W - SHIP_X + 150) / l.f;
      l.zaun.cover(from, to);
      l.pil.cover(from, to);
    }
    this.piers.cover(cam.x - SHIP_X - 200, cam.x + W);
  }

  drawFar(ctx: CanvasRenderingContext2D, cam: Cam, t: number): void {
    this.drawLayer(ctx, this.far, cam, t);
  }

  drawMid(ctx: CanvasRenderingContext2D, cam: Cam, t: number): void {
    this.drawLayer(ctx, this.mid, cam, t);
  }

  /** Everything in the ship's own layer, behind the ship. Chimney tops are reported to `vent`. */
  drawNear(ctx: CanvasRenderingContext2D, cam: Cam, t: number, vent: Vent): void {
    this.drawSludge(ctx, cam, t);
    for (const p of this.piers.items) this.drawPier(ctx, p, cam);
    this.drawLayer(ctx, this.near, cam, t, vent);
  }

  private drawLayer(ctx: CanvasRenderingContext2D, l: Layer, cam: Cam, t: number, vent?: Vent): void {
    // waterfalls behind Zaun's buildings, the dam above them, Piltover on top
    this.drawDam(ctx, cam, l.f, l.dam, t);
    for (const b of l.zaun.items) drawZaun(ctx, b, cam, l.f, l.zp, t, vent);
    for (const b of l.pil.items) drawPiltover(ctx, b, cam, l.f, l.pp, t);
  }

  /**
   * The border: a great art-deco dam that Piltover stands on. Water (and
   * whatever Piltover throws away) pours out of it down into Zaun.
   */
  private drawDam(ctx: CanvasRenderingContext2D, cam: Cam, f: number, s: DamStyle, t: number): void {
    const yTop = screenY(PIL_GROUND, cam, f);
    const yBot = screenY(ZONE.bridge, cam, f);
    const fallEnd = Math.min(H, screenY(ZONE.sewerTop, cam, f));
    if (yTop > H || fallEnd < 0) return;

    // waterfalls
    const step = 230 * f;
    const fw = Math.max(2, Math.round(8 * f));
    if (yBot < H && f > FAR_F) {
      for (let x = wrap(40 - cam.x * f, step) - step; x < W + step; x += step) {
        for (let y = Math.max(0, Math.round(yBot)); y < fallEnd; y++) {
          const k = (y - yBot) / Math.max(1, fallEnd - yBot);
          const a = 0.85 * (1 - k) ** 0.6;
          if (a < 0.03) break;
          const stripe = wrap(y - t * 90 * f + x, 6) < 3;
          const col = stripe ? '207,230,236' : '150,190,204';
          const spread = Math.round(k * 4 * f);
          px(ctx, x - spread, y, fw + spread * 2, 1, `rgba(${col},${a.toFixed(3)})`);
        }
        // mist where the water leaves the dam
        if (s.detail) for (let i = 0; i < 3; i++) {
          const mx = x - 4 + Math.sin(t * 2 + i * 2 + x) * 3;
          px(ctx, mx, yBot + 2 + i * 3, fw + 8, 3, 'rgba(230,240,240,0.25)');
        }
      }
    }
    if (yBot < -2) return;

    // the dam wall
    const th = yBot - yTop;
    px(ctx, 0, yTop, W, th, s.body);
    const ribStep = 32 * f;
    const ribW = Math.max(2, Math.round(7 * f));
    for (let x = wrap(-cam.x * f, ribStep) - ribStep; x < W; x += ribStep) {
      px(ctx, x, yTop, ribW, th, s.rib);
      if (s.detail) {
        // stacked chevrons on every rib
        for (let y = yTop + 4; y < yBot - 3; y += 5) {
          line(ctx, x, y + 2, x + ribW / 2, y, s.accent);
          line(ctx, x + ribW / 2, y, x + ribW - 1, y + 2, s.accent);
        }
      }
    }
    // outlets where the falls start
    for (let x = wrap(40 - cam.x * f, step) - step; x < W + step; x += step) {
      px(ctx, x - 2, yBot - Math.max(3, 8 * f), fw + 4, Math.max(3, 8 * f), s.dark);
    }
    // corbelled underside
    for (let sx = 0; sx < W; sx++) {
      const u = wrap(sx + cam.x * f, ribStep) / (ribStep / 2) - 1;
      const d = Math.max(1, (2 + 5 * u * u) * f * 1.5);
      px(ctx, sx, yBot, 1, d, s.body);
    }
    px(ctx, 0, yBot - 1, W, 1, s.dark);
    px(ctx, 0, yTop, W, Math.max(1, 2 * f), s.accent);

    if (s.detail) {
      // balustrade and street lamps along Piltover's edge
      px(ctx, 0, yTop - 4, W, 1, s.accent);
      for (let x = wrap(-cam.x, 4); x < W; x += 4) px(ctx, x, yTop - 3, 1, 3, s.rib);
      const lamp = PAL.bridgeLamp;
      for (let x = wrap(20 - cam.x, 64); x < W; x += 64) {
        px(ctx, x, yTop - 12, 1, 12, '#2c2620');
        px(ctx, x - 3, yTop - 17, 7, 7, css(lamp, 0.18 + 0.04 * Math.sin(t * 3 + x)));
        px(ctx, x - 1, yTop - 14, 3, 2, css(lamp));
      }
    }
  }

  // ------------------------------------------------------------- the sewer

  /** Back wall of the sewer vault; drawn after the haze so it stays dark. */
  drawSewerBack(ctx: CanvasRenderingContext2D, cam: Cam): void {
    const top = screenY(ZONE.sewerTop, cam, BACKWALL_F);
    if (top > H) return;
    const y0 = Math.max(0, top);
    px(ctx, 0, y0, W, H - y0, '#16121f');
    const mortar = '#0f0c16';
    const rowH = 4;
    const ox = wrap(-cam.x * BACKWALL_F, 16);
    for (let y = top + rowH, row = 0; y < H; y += rowH, row++) {
      if (y < 0) continue;
      px(ctx, 0, y, W, 1, mortar);
      const off = (row & 1) * 8;
      for (let x = ox + off - 16; x < W; x += 16) px(ctx, x, y - rowH + 1, 1, rowH - 1, mortar);
    }
    const k0 = Math.floor((cam.x * BACKWALL_F - 200) / 150);
    for (let k = k0; k < k0 + 5; k++) {
      const cx = screenX(k * 150 / BACKWALL_F, cam, BACKWALL_F);
      const cy = screenY(k % 2 ? 90 : 190, cam, BACKWALL_F);
      if (cx < -30 || cx > W + 30 || cy < -20 || cy > H + 20) continue;
      for (let dy = -10; dy <= 8; dy++) {
        const hw = dy > 0 ? 13 : Math.sqrt(Math.max(0, 100 - dy * dy)) * 1.3;
        px(ctx, cx - hw, cy + dy, hw * 2, 1, dy > 4 ? '#0b1410' : '#07060b');
      }
      px(ctx, cx - 8, cy + 5, 16, 3, css(PAL.sludgeDeep, 0.8));
    }
    for (const a of [60, 230]) {
      const y = screenY(a, cam, BACKWALL_F);
      if (y < -4 || y > H) continue;
      px(ctx, 0, y, W, 3, css(PAL.pipe));
      px(ctx, 0, y, W, 1, css(PAL.pipeHi));
      for (let x = wrap(-cam.x * BACKWALL_F, 48); x < W; x += 48) px(ctx, x, y - 1, 2, 5, css(PAL.pipeHi));
    }
    if (top >= 0) px(ctx, 0, top, W, 2, css(PAL.sewerBrickHi));
  }

  private drawSludge(ctx: CanvasRenderingContext2D, cam: Cam, t: number): void {
    const y = screenY(ZONE.sludge, cam);
    if (y - 50 > H) return;
    for (let k = 0; k < 10; k++) px(ctx, 0, y - (k + 1) * 4, W, 4, css(PAL.sludge, 0.1 * (1 - k / 10)));
    if (y > H) return;
    px(ctx, 0, y, W, H - y + 1, css(PAL.sludgeDeep));
    const surf = css(PAL.sludge);
    for (let x = 0; x < W; x += 2) px(ctx, x, y + Math.round(Math.sin((x + cam.x) * 0.21 + t * 2.2)), 2, 2, surf);
    for (let i = 0; i < 8; i++) {
      const bx = wrap(i * 47 + 11 - cam.x, W);
      const phase = (t * 0.7 + i * 0.37) % 1;
      if (phase < 0.25) px(ctx, bx, y + 6 - phase * 16, 2, 2, css(PAL.sludge, 0.8));
    }
  }

  private drawPier(ctx: CanvasRenderingContext2D, p: Pier, cam: Cam): void {
    const x = screenX(p.x, cam);
    if (x > W + 10 || x + p.w + p.gap < -10) return;
    const top = screenY(ZONE.sewerTop, cam);
    const bottom = screenY(ZONE.sludge, cam) + 4;
    if (bottom < 0 || top > H) return;
    const brick = css(PAL.sewerBrick);
    const mortar = css(PAL.sewerMortar);
    const hi = css(PAL.sewerBrickHi);
    px(ctx, x, top, p.w, bottom - top, brick);
    for (let y = top + 4, row = 0; y < bottom; y += 4, row++) {
      px(ctx, x, y, p.w, 1, mortar);
      px(ctx, x + 4 + (row & 1) * 6, y - 3, 1, 3, mortar);
    }
    px(ctx, x, top, 1, bottom - top, hi);
    const ax = x + p.w;
    for (let i = 0; i < p.gap; i++) {
      const u = (i / p.gap) * 2 - 1;
      const d = 6 + 30 * u * u;
      px(ctx, ax + i, top, 1, d, brick);
      px(ctx, ax + i, top + d, 1, 1, hi);
    }
    if (p.pipe) {
      px(ctx, x + p.w - 5, top, 3, bottom - top, css(PAL.pipe));
      px(ctx, x + p.w - 5, top, 1, bottom - top, css(PAL.pipeHi));
    }
  }
}
