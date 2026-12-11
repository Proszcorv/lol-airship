import { css, type RGB } from './color';
import { px, screenX, screenY, wrap, type Cam } from './draw';
import { mulberry32, range } from './random';
import { H, PAL, PX_PER_M, W, ZONE } from './world';

/** Parallax factors. */
export const FAR_F = 0.45;
const BACKWALL_F = 0.75;

/** Thickness of the border slab, in meters. */
const SLAB_M = 24;

type Roof = 'none' | 'chimney' | 'glassDome' | 'pitch' | 'dome' | 'spire' | 'clock';

/** One setback level of a building: altitudes in meters, x/w in pixels relative to the column. */
interface Tier {
  a0: number;
  a1: number;
  dx: number;
  w: number;
}

interface Column {
  x: number;
  w: number;
  gap: number; // pixels to the next column
  tiers: Tier[];
  roof: Roof;
  win: number[];
  pipe: boolean;
  banner: boolean;
  /** Cable (Zaun) or walkway (Piltover) to the next column, at this altitude. */
  link: { alt: number; sag: number; items: { dx: number; kind: 'lantern' | 'cloth'; color: string }[] } | null;
}

interface FarTower {
  x: number;
  w: number;
  a0: number;
  a1: number;
  style: 'zaun' | 'pilt';
  top: 'flat' | 'dome' | 'spire' | 'pipe';
  win: number[];
}

interface Pier {
  x: number;
  w: number;
  gap: number;
  pipe: boolean;
}

export interface Emitter {
  x: number;
  alt: number;
}

const CLOTH = ['#5a4a3a', '#3e5a52', '#6a3a3a', '#4a4a5a', '#7a6a4a'];

/**
 * An endless strip of generated items along x. Items are made in order from
 * one seeded generator, so the city is the same for every player as long as
 * the camera only moves forward.
 */
class Strip<T extends { x: number; w: number }> {
  readonly items: T[] = [];
  private nextX: number;
  private readonly r: () => number;

  constructor(seed: number, startX: number, private readonly make: (r: () => number, x: number) => { item: T; next: number }) {
    this.r = mulberry32(seed);
    this.nextX = startX;
  }

  /** Make sure items cover [from, to] (world x of this layer); drop ones far behind. */
  cover(from: number, to: number): void {
    while (this.nextX < to) {
      const { item, next } = this.make(this.r, this.nextX);
      this.items.push(item);
      this.nextX = next;
    }
    while (this.items.length && this.items[0].x + this.items[0].w + 200 < from) this.items.shift();
  }
}

/** The procedurally generated vertical city, endless along x. */
export class City {
  private readonly farPilt = new Strip<FarTower>(11, -400, (r, x) => {
    const w = Math.round(range(r, 10, 22));
    const k = r();
    return {
      item: {
        x, w, a0: 980, a1: range(r, 1150, 1650), style: 'pilt',
        top: k < 0.4 ? 'spire' : k < 0.7 ? 'dome' : 'flat', win: Array.from({ length: 16 }, r),
      },
      next: x + w + range(r, 4, 18),
    };
  });

  private readonly farZaun = new Strip<FarTower>(12, -400, (r, x) => {
    const w = Math.round(range(r, 10, 26));
    const k = r();
    return {
      item: {
        x, w, a0: range(r, 150, 260), a1: range(r, 380, 980), style: 'zaun',
        top: k < 0.3 ? 'dome' : k < 0.6 ? 'pipe' : 'flat', win: Array.from({ length: 16 }, r),
      },
      next: x + w + range(r, 3, 16),
    };
  });

  private readonly piers = new Strip<Pier>(13, -300, (r, x) => {
    const gap = Math.round(range(r, 90, 130));
    return { item: { x, w: 16, gap, pipe: r() < 0.5 }, next: x + 16 + gap };
  });

  private readonly zaunCols = new Strip<Column>(14, -300, (r, x) => {
    const w = Math.round(range(r, 28, 64));
    const gap = Math.round(range(r, 18, 70));
    const top = r() < 0.45 ? ZONE.bridge : range(r, 480, 960);
    const tiers = makeTiers(r, ZONE.sewerTop, top, w, 80, 220, 0, 6);
    const k = r();
    const roof: Roof = top >= ZONE.bridge ? 'none' : k < 0.4 ? 'chimney' : k < 0.6 ? 'glassDome' : 'none';
    const link = r() < 0.6 ? makeCable(r, gap, top) : null;
    return {
      item: { x, w, gap, tiers, roof, win: Array.from({ length: 18 }, r), pipe: r() < 0.4, banner: false, link },
      next: x + w + gap,
    };
  });

  private readonly pilCols = new Strip<Column>(15, -300, (r, x) => {
    const w = Math.round(range(r, 26, 60));
    const gap = Math.round(range(r, 16, 60));
    const top = 1150 + 610 * Math.pow(r(), 0.8);
    const tiers = makeTiers(r, ZONE.bridge + SLAB_M, top, w, 70, 200, 2, 8);
    const k = r();
    const roof: Roof = top > 1560 ? 'spire'
      : k < 0.3 ? 'pitch' : k < 0.5 ? 'dome' : k < 0.65 ? 'clock' : k < 0.8 ? 'spire' : 'none';
    // Walkways stay below the lowest possible roof so they never float.
    const link = r() < 0.35 ? { alt: range(r, ZONE.bridge + 70, 1130), sag: 0, items: [] } : null;
    return {
      item: { x, w, gap, tiers, roof, win: Array.from({ length: 18 }, r), pipe: false, banner: r() < 0.3, link },
      next: x + w + gap,
    };
  });

  /** Generate whatever the camera can see (plus a margin). Call once per frame. */
  update(cam: Cam): void {
    const span = (f: number) => [cam.x - 200 / f, cam.x + (W + 200) / f] as const;
    const [n0, n1] = span(1);
    const [f0, f1] = span(FAR_F);
    this.farPilt.cover(f0, f1);
    this.farZaun.cover(f0, f1);
    this.piers.cover(n0, n1);
    this.zaunCols.cover(n0, n1);
    this.pilCols.cover(n0, n1);
  }

  /** Chimney tops currently on screen, for the smoke particles. */
  *chimneys(cam: Cam): Generator<Emitter> {
    for (const c of this.zaunCols.items) {
      if (c.roof !== 'chimney') continue;
      const t = c.tiers[c.tiers.length - 1];
      const x = c.x + t.dx + t.w * 0.3 + 1.5;
      const sx = screenX(x, cam);
      const sy = screenY(t.a1, cam);
      if (sx > -10 && sx < W + 10 && sy > -20 && sy < H + 20) yield { x, alt: t.a1 + 14 };
    }
  }

  // ------------------------------------------------------------------ drawing

  /** Distant towers of both cities. */
  drawFar(ctx: CanvasRenderingContext2D, cam: Cam, t: number): void {
    for (const f of this.farPilt.items) this.drawFarTower(ctx, f, cam, t);
    for (const f of this.farZaun.items) this.drawFarTower(ctx, f, cam, t);
  }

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
    // arched drain mouths in the back wall, every 150 px of that layer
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
    // two long pipes along the wall
    for (const a of [60, 230]) {
      const y = screenY(a, cam, BACKWALL_F);
      if (y < -4 || y > H) continue;
      px(ctx, 0, y, W, 3, css(PAL.pipe));
      px(ctx, 0, y, W, 1, css(PAL.pipeHi));
      for (let x = wrap(-cam.x * BACKWALL_F, 48); x < W; x += 48) px(ctx, x, y - 1, 2, 5, css(PAL.pipeHi));
    }
    if (top >= 0) px(ctx, 0, top, W, 2, css(PAL.sewerBrickHi));
  }

  /** Everything in the ship's own layer, behind the ship. */
  drawNear(ctx: CanvasRenderingContext2D, cam: Cam, t: number): void {
    this.drawSludge(ctx, cam, t);
    for (const p of this.piers.items) this.drawPier(ctx, p, cam);
    for (const c of this.zaunCols.items) this.drawZaunColumn(ctx, c, cam, t);
    this.drawSlab(ctx, cam, t);
    for (const c of this.pilCols.items) this.drawPilColumn(ctx, c, cam, t);
  }

  private drawFarTower(ctx: CanvasRenderingContext2D, f: FarTower, cam: Cam, t: number): void {
    const x = screenX(f.x, cam, FAR_F);
    if (x + f.w < -10 || x > W + 10) return;
    const top = screenY(f.a1, cam, FAR_F);
    const bottom = screenY(f.a0, cam, FAR_F);
    if (bottom < -30 || top > H + 30) return;
    const zaun = f.style === 'zaun';
    const body = css(zaun ? PAL.zaunFar : PAL.pilFar);
    const edge = css(zaun ? PAL.zaunFarEdge : PAL.pilFarEdge);
    const y0 = Math.max(-40, top);
    const y1 = Math.min(H + 10, bottom);
    px(ctx, x, y0, f.w, y1 - y0, body);
    px(ctx, x + f.w - 1, y0, 1, y1 - y0, edge);
    for (let y = top + 18; y < y1 - 4; y += 18) if (y > -2) px(ctx, x - 1, y, f.w + 2, 1, edge);

    const cx = x + f.w / 2;
    if (f.top === 'spire') {
      const sh = f.w * 1.5;
      for (let dy = 0; dy < sh; dy++) {
        const w = Math.max(1, (f.w - 2) * (1 - dy / sh));
        px(ctx, cx - w / 2, top - dy - 1, w, 1, body);
      }
      px(ctx, cx - 0.5, top - sh - 2, 1, 2, css(PAL.pilTrim));
    } else if (f.top === 'dome') {
      const rr = Math.floor(f.w / 2) - 1;
      const col = zaun ? css(PAL.glass, 0.9) : css(PAL.pilDome);
      for (let dy = 0; dy < rr; dy++) {
        const hw = Math.sqrt(rr * rr - dy * dy);
        px(ctx, cx - hw, top - dy - 1, hw * 2, 1, col);
      }
    } else if (f.top === 'pipe') {
      px(ctx, x + f.w - 5, top - 7, 2, 7, edge);
    }

    const lit = css(zaun ? PAL.zaunWindow : PAL.pilWindow, zaun ? 1 : 0.8);
    const on = zaun ? 0.16 : 0.12;
    let k = 0;
    for (let y = top + 4; y < y1 - 3; y += 6) {
      for (let wx = x + 2; wx < x + f.w - 3; wx += 4) {
        const v = f.win[k++ % f.win.length];
        if (v >= on || y < -4) continue;
        if (zaun && Math.sin(t * 3 + v * 40) < -0.75) continue;
        px(ctx, wx, y, 2, 2, lit);
      }
    }
  }

  private drawSludge(ctx: CanvasRenderingContext2D, cam: Cam, t: number): void {
    const y = screenY(ZONE.sludge, cam);
    if (y - 50 > H) return;
    for (let k = 0; k < 10; k++) px(ctx, 0, y - (k + 1) * 4, W, 4, css(PAL.sludge, 0.1 * (1 - k / 10)));
    if (y > H) return;
    px(ctx, 0, y, W, H - y + 1, css(PAL.sludgeDeep));
    const surf = css(PAL.sludge);
    const ox = cam.x;
    for (let x = 0; x < W; x += 2) {
      px(ctx, x, y + Math.round(Math.sin((x + ox) * 0.21 + t * 2.2)), 2, 2, surf);
    }
    for (let i = 0; i < 8; i++) {
      const bx = wrap(i * 47 + 11 - ox, W);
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
    // vault arch spanning to the next pier
    const ax = x + p.w;
    const span = p.gap;
    for (let i = 0; i < span; i++) {
      const u = (i / span) * 2 - 1;
      const d = 6 + 30 * u * u;
      px(ctx, ax + i, top, 1, d, brick);
      px(ctx, ax + i, top + d, 1, 1, hi);
    }
    if (p.pipe) {
      px(ctx, x + p.w - 5, top, 3, bottom - top, css(PAL.pipe));
      px(ctx, x + p.w - 5, top, 1, bottom - top, css(PAL.pipeHi));
    }
  }

  private drawZaunColumn(ctx: CanvasRenderingContext2D, c: Column, cam: Cam, t: number): void {
    const x = screenX(c.x, cam);
    if (x > W + 10 || x + c.w + c.gap < -10) return;
    const body = css(PAL.zaunBody);
    const hi = css(PAL.zaunBodyHi);
    let k = 0;
    for (const tier of c.tiers) {
      const top = screenY(tier.a1, cam);
      const bottom = screenY(tier.a0, cam);
      if (bottom < -2 || top > H + 2) { k += 20; continue; }
      const tx = x + tier.dx;
      px(ctx, tx, top, tier.w, bottom - top, body);
      px(ctx, tx, top, 1, bottom - top, hi);
      px(ctx, tx, top, tier.w, 1, hi);
      for (let y = top + 5; y < bottom - 4; y += 7) {
        if (y < -4 || y > H) { k += 6; continue; }
        for (let wx = tx + 3; wx < tx + tier.w - 3; wx += 5) {
          const v = c.win[k++ % c.win.length];
          if (v >= 0.3) continue;
          if (Math.sin(t * 2.5 + v * 50) < -0.85) continue;
          px(ctx, wx, y, 2, 3, css(v < 0.05 ? PAL.zaunFire : PAL.zaunWindow));
        }
      }
      // little balcony ledge on the left face
      px(ctx, tx - 3, bottom - 6, 3, 1, hi);
      if (c.pipe) {
        const py = top + (bottom - top) * 0.45;
        px(ctx, tx, py, tier.w, 2, css(PAL.pipe));
        px(ctx, tx, py, tier.w, 1, css(PAL.pipeHi));
      }
    }

    const last = c.tiers[c.tiers.length - 1];
    const top = screenY(last.a1, cam);
    const tx = x + last.dx;
    if (c.roof === 'chimney') {
      const cx = tx + last.w * 0.3;
      px(ctx, cx, top - 8, 3, 8, body);
      px(ctx, cx - 1, top - 9, 5, 1, hi);
    } else if (c.roof === 'glassDome') {
      const rr = Math.min(10, Math.floor(last.w * 0.35));
      const cx = tx + last.w / 2;
      for (let dy = 0; dy < rr; dy++) {
        const hw = Math.sqrt(rr * rr - dy * dy);
        px(ctx, cx - hw, top - dy - 1, hw * 2, 1, css(PAL.glass));
      }
      for (let i = -1; i <= 1; i++) px(ctx, cx + i * rr * 0.5, top - rr * 0.85, 1, rr * 0.85, body);
      px(ctx, cx - 1, top - rr - 1, 2, 1, css(PAL.zaunWindow));
    }

    if (c.link) this.drawCable(ctx, c, x, cam, t);
  }

  private drawCable(ctx: CanvasRenderingContext2D, c: Column, x: number, cam: Cam, t: number): void {
    const link = c.link!;
    const y0 = screenY(link.alt, cam);
    if (y0 < -20 || y0 > H + 20) return;
    const x0 = x + c.w;
    const span = c.gap;
    const sagAt = (i: number) => y0 + link.sag * (1 - ((i - span / 2) / (span / 2)) ** 2);
    for (let i = 0; i < span; i++) px(ctx, x0 + i, sagAt(i), 1, 1, '#101814');
    for (const it of link.items) {
      const y = sagAt(it.dx);
      if (it.kind === 'lantern') {
        px(ctx, x0 + it.dx, y + 1, 1, 2, '#101814');
        const on = Math.sin(t * 4 + it.dx) > -0.9;
        px(ctx, x0 + it.dx - 1, y + 3, 3, 2, on ? it.color : '#203028');
      } else {
        const sway = Math.round(Math.sin(t * 1.5 + it.dx) * 0.6);
        px(ctx, x0 + it.dx - 1 + sway, y + 1, 4, 5, it.color);
      }
    }
  }

  private drawSlab(ctx: CanvasRenderingContext2D, cam: Cam, t: number): void {
    const y = screenY(ZONE.bridge + SLAB_M, cam);
    const th = Math.round(SLAB_M * PX_PER_M);
    if (y < -60 || y > H + 20) return;
    const stone = css(PAL.bridgeStone);
    const lit = css(PAL.bridgeLit);
    const dark = '#3c342c';
    // underside arches every 96 px
    for (let sx = 0; sx < W; sx++) {
      const u = wrap(sx + cam.x, 96) / 48 - 1;
      const d = 3 + 16 * u * u;
      px(ctx, sx, y + th, 1, d, stone);
      px(ctx, sx, y + th + d, 1, 1, dark);
    }
    px(ctx, 0, y, W, th, stone);
    px(ctx, 0, y, W, 1, lit);
    px(ctx, 0, y + th - 2, W, 1, dark);
    // drain pipes hanging off the underside, dripping into Zaun
    for (let x = wrap(40 - cam.x, 140); x < W; x += 140) {
      px(ctx, x, y + th, 3, 12, css(PAL.pipe));
      px(ctx, x, y + th, 1, 12, css(PAL.pipeHi));
      const ph = (t * 0.9 + x * 0.01) % 1;
      px(ctx, x + 1, y + th + 13 + ph * 30, 1, 2, css(PAL.sludge, 1 - ph));
    }
    // balustrade and lamps on top
    px(ctx, 0, y - 4, W, 1, lit);
    for (let x = wrap(-cam.x, 4); x < W; x += 4) px(ctx, x, y - 3, 1, 3, stone);
    const lamp: RGB = PAL.bridgeLamp;
    for (let x = wrap(20 - cam.x, 64); x < W; x += 64) {
      px(ctx, x, y - 12, 1, 12, '#2c2620');
      px(ctx, x - 3, y - 17, 7, 7, css(lamp, 0.18 + 0.04 * Math.sin(t * 3 + x)));
      px(ctx, x - 1, y - 14, 3, 2, css(lamp));
    }
  }

  private drawPilColumn(ctx: CanvasRenderingContext2D, c: Column, cam: Cam, t: number): void {
    const x = screenX(c.x, cam);
    if (x > W + 10 || x + c.w + c.gap < -10) return;
    const stone = css(PAL.pilStone);
    const shade = css(PAL.pilShade);
    const trim = css(PAL.pilTrim);
    let k = 0;
    for (const tier of c.tiers) {
      const top = screenY(tier.a1, cam);
      const bottom = screenY(tier.a0, cam);
      if (bottom < -2 || top > H + 30) { k += 20; continue; }
      const tx = x + tier.dx;
      px(ctx, tx, top, tier.w, bottom - top, stone);
      const sw = Math.max(2, Math.round(tier.w * 0.25));
      px(ctx, tx + tier.w - sw, top, sw, bottom - top, shade);
      px(ctx, tx, top, 1, bottom - top, css(PAL.pilFarEdge));
      px(ctx, tx - 1, top, tier.w + 2, 2, trim);
      for (let y = top + 14; y < bottom + 1; y += 12) {
        if (y < -12 || y > H + 12) { k += 6; continue; }
        if (y < bottom - 2) px(ctx, tx, y, tier.w, 1, trim);
        for (let wx = tx + 4; wx < tx + tier.w - 3; wx += 6) {
          const v = c.win[k++ % c.win.length];
          px(ctx, wx, y - 8, 2, 5, v < 0.25 ? css(PAL.pilWindow) : '#6a7890');
          px(ctx, wx, y - 9, 2, 1, shade);
        }
      }
    }
    const last = c.tiers[c.tiers.length - 1];
    const top = screenY(last.a1, cam);
    if (c.banner) {
      const first = c.tiers[0];
      const bx = x + first.dx - 3;
      const by = screenY(first.a1, cam) + 4;
      px(ctx, bx, by, 3, 11, '#9a3a34');
      px(ctx, bx, by, 3, 1, trim);
    }
    this.drawPilRoof(ctx, c.roof, x + last.dx, last.w, top, t);
    if (c.link) {
      const y = screenY(c.link.alt, cam);
      if (y > -10 && y < H + 10) {
        const x0 = x + c.w;
        px(ctx, x0, y, c.gap, 2, stone);
        px(ctx, x0, y + 2, c.gap, 1, shade);
        px(ctx, x0, y - 4, c.gap, 1, trim);
        for (let i = 2; i < c.gap; i += 6) px(ctx, x0 + i, y - 3, 1, 3, trim);
      }
    }
  }

  private drawPilRoof(ctx: CanvasRenderingContext2D, roof: Roof, x: number, w: number, top: number, t: number): void {
    const trim = css(PAL.pilTrim);
    const cx = x + w / 2;
    switch (roof) {
      case 'pitch': {
        const rh = Math.min(16, Math.round(w * 0.4));
        for (let dy = 0; dy < rh; dy++) {
          const rw = (w + 2) * (1 - dy / rh);
          px(ctx, cx - rw / 2, top - dy - 1, rw, 1, css(PAL.pilRoof));
        }
        break;
      }
      case 'dome': {
        const rr = Math.min(11, Math.floor(w * 0.35));
        for (let dy = 0; dy < rr; dy++) {
          const hw = Math.sqrt(rr * rr - dy * dy);
          px(ctx, cx - hw, top - dy - 1, hw * 2, 1, css(PAL.pilDome));
        }
        px(ctx, cx - 0.5, top - rr - 5, 1, 5, trim);
        break;
      }
      case 'spire': {
        const sh = 28;
        const base = Math.min(w * 0.6, 16);
        for (let dy = 0; dy < sh; dy++) {
          const sw = Math.max(1, base * (1 - dy / sh));
          px(ctx, cx - sw / 2, top - dy - 1, sw, 1, css(PAL.pilShade));
        }
        px(ctx, cx - 0.5, top - sh - 3, 1, 3, trim);
        break;
      }
      case 'clock': {
        const ccy = top + 9;
        const rr = 5;
        for (let dy = -rr; dy <= rr; dy++) {
          const hw = Math.sqrt(rr * rr - dy * dy);
          px(ctx, cx - hw, ccy + dy, hw * 2, 1, Math.abs(dy) === rr ? trim : '#f0e6c8');
        }
        const ang = t * 0.4;
        for (let i = 1; i <= 3; i++) px(ctx, cx + Math.cos(ang) * i, ccy + Math.sin(ang) * i, 1, 1, '#2a2218');
        px(ctx, cx, ccy - 2, 1, 2, '#2a2218');
        break;
      }
      default:
        break;
    }
  }
}

/** Stack setback tiers from `a0` to `top`, each a bit narrower than the last. */
function makeTiers(
  r: () => number, a0: number, top: number, w: number,
  minH: number, maxH: number, minInset: number, maxInset: number,
): Tier[] {
  const tiers: Tier[] = [];
  let a = a0;
  let dx = 0;
  let tw = w;
  while (a < top - 10) {
    const a1 = Math.min(a + range(r, minH, maxH), top);
    tiers.push({ a0: a, a1, dx, w: tw });
    const inL = Math.round(range(r, minInset, maxInset));
    const inR = Math.round(range(r, minInset, maxInset));
    if (tw - inL - inR >= 12) {
      dx += inL;
      tw -= inL + inR;
    }
    a = a1;
  }
  return tiers;
}

function makeCable(r: () => number, span: number, top: number): Column['link'] {
  const items: NonNullable<Column['link']>['items'] = [];
  const n = Math.floor(range(r, 0, Math.max(1, span / 14)));
  for (let j = 0; j < n; j++) {
    const lantern = r() < 0.5;
    items.push({
      dx: Math.round(range(r, 3, span - 3)),
      kind: lantern ? 'lantern' : 'cloth',
      color: lantern ? (r() < 0.75 ? css(PAL.zaunWindow) : css(PAL.zaunFire)) : CLOTH[Math.floor(r() * CLOTH.length)],
    });
  }
  return { alt: range(r, ZONE.sewerTop + 60, Math.max(ZONE.sewerTop + 80, top - 40)), sag: range(r, 2, 6), items };
}
