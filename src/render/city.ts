import { css, lerp, type RGB } from './color';
import { px, screenY } from './draw';
import { mulberry32, range } from './random';
import { PAL, W, H, ZONE } from './world';

type Side = 'L' | 'R';
type Style = 'sewer' | 'zaun' | 'pilt';
type Roof = 'none' | 'chimney' | 'glassDome' | 'pitch' | 'dome' | 'spire' | 'clock';

/** A building or wall segment hugging the left or right screen edge. */
interface Block {
  side: Side;
  a0: number;
  a1: number;
  depth: number;
  style: Style;
  roof: Roof;
  win: number[];
  pipe: boolean;
  banner: boolean;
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

interface Cable {
  alt: number;
  sag: number;
  items: { x: number; kind: 'lantern' | 'cloth'; color: string }[];
}

export interface Emitter {
  x: number;
  alt: number;
}

/** Parallax factors. */
export const FAR_F = 0.55;
const BACKWALL_F = 0.75;

const CLOTH = ['#5a4a3a', '#3e5a52', '#6a3a3a', '#4a4a5a', '#7a6a4a'];

/**
 * The procedurally generated vertical city. Generation is deterministic so
 * every player sees the same city.
 */
export class City {
  readonly blocks: Block[] = [];
  readonly far: FarTower[] = [];
  readonly cables: Cable[] = [];
  readonly walkways: number[] = [];
  readonly chimneys: Emitter[] = [];

  constructor(seed = 7) {
    const r = mulberry32(seed);
    for (const side of ['L', 'R'] as const) {
      this.genSewer(r, side);
      this.genZaun(r, side);
      this.genPiltover(r, side);
    }
    this.genFar(r);
    this.genCables(r);
    for (let i = 0; i < 3; i++) this.walkways.push(Math.round(range(r, 1150, 1580)));
  }

  // ---------------------------------------------------------------- generation

  private genSewer(r: () => number, side: Side): void {
    let a = ZONE.sludge - 200;
    while (a < ZONE.sewerTop) {
      const a1 = Math.min(a + range(r, 24, 60), ZONE.sewerTop);
      this.blocks.push({
        side, a0: a, a1, depth: Math.round(range(r, 24, 34)), style: 'sewer',
        roof: 'none', win: [], pipe: r() < 0.45, banner: false,
      });
      a = a1;
    }
  }

  private genZaun(r: () => number, side: Side): void {
    let a = ZONE.sewerTop;
    while (a < ZONE.bridge - 12) {
      const a1 = Math.min(a + range(r, 26, 84), ZONE.bridge - 6);
      const k = r();
      const roof: Roof = k < 0.35 ? 'chimney' : k < 0.5 ? 'glassDome' : 'none';
      const depth = Math.round(range(r, 18, 54));
      this.blocks.push({
        side, a0: a, a1, depth, style: 'zaun', roof,
        win: Array.from({ length: 14 }, r), pipe: r() < 0.4, banner: false,
      });
      if (roof === 'chimney') {
        const cx = side === 'L' ? depth * 0.4 + 1 : W - depth * 0.4 - 2;
        this.chimneys.push({ x: cx, alt: a1 + 9 });
      }
      a = a1 + (r() < 0.3 ? range(r, 2, 8) : 0);
    }
  }

  private genPiltover(r: () => number, side: Side): void {
    let a = ZONE.bridge + 8;
    let parity = side === 'L' ? 0 : 1;
    while (a < ZONE.piltoverTop) {
      const t = (a - ZONE.bridge) / (ZONE.piltoverTop - ZONE.bridge);
      const a1 = Math.min(a + range(r, 34, 90), ZONE.piltoverTop);
      const last = a1 >= ZONE.piltoverTop;
      const k = r();
      const roof: Roof = last ? 'spire'
        : k < 0.3 ? 'pitch' : k < 0.5 ? 'dome' : k < 0.65 ? 'clock' : k < 0.8 ? 'spire' : 'none';
      const depth = Math.max(12, Math.round(lerp(50, 18, t) + (parity++ % 2 ? 8 : -6) + range(r, -3, 3)));
      this.blocks.push({
        side, a0: a, a1, depth, style: 'pilt', roof,
        win: Array.from({ length: 14 }, r), pipe: false, banner: r() < 0.3,
      });
      a = a1 + range(r, 0, 10);
    }
  }

  private genFar(r: () => number): void {
    // Piltover first so Zaun's far towers draw over its feet.
    let x = range(r, -6, 4);
    while (x < W + 4) {
      const w = Math.round(range(r, 8, 16));
      const k = r();
      this.far.push({
        x, w, a0: 980, a1: range(r, 1150, 1650), style: 'pilt',
        top: k < 0.4 ? 'spire' : k < 0.7 ? 'dome' : 'flat',
        win: Array.from({ length: 16 }, r),
      });
      x += w + range(r, 4, 14);
    }
    // The great tower: the very top of the city, straight above the ship.
    this.far.push({ x: 82, w: 16, a0: 960, a1: 1900, style: 'pilt', top: 'spire', win: Array.from({ length: 16 }, r) });

    x = range(r, -6, 2);
    while (x < W + 6) {
      const w = Math.round(range(r, 8, 20));
      const k = r();
      this.far.push({
        x, w, a0: range(r, 150, 260), a1: range(r, 380, 980), style: 'zaun',
        top: k < 0.3 ? 'dome' : k < 0.6 ? 'pipe' : 'flat',
        win: Array.from({ length: 16 }, r),
      });
      x += w + range(r, 3, 12);
    }
  }

  private genCables(r: () => number): void {
    for (let i = 0; i < 10; i++) {
      const items: Cable['items'] = [];
      const n = Math.floor(range(r, 1, 5));
      for (let j = 0; j < n; j++) {
        const lantern = r() < 0.5;
        items.push({
          x: Math.round(range(r, 30, 150)),
          kind: lantern ? 'lantern' : 'cloth',
          color: lantern ? (r() < 0.75 ? css(PAL.zaunWindow) : css(PAL.zaunFire)) : CLOTH[Math.floor(r() * CLOTH.length)],
        });
      }
      this.cables.push({ alt: Math.round(range(r, 360, 950)), sag: range(r, 3, 10), items });
    }
  }

  /** Inner edge x of the sewer wall on `side` at `alt`, or null outside the sewer. */
  wallEdge(side: Side, alt: number): number | null {
    for (const b of this.blocks) {
      if (b.style === 'sewer' && b.side === side && alt >= b.a0 && alt < b.a1) {
        return side === 'L' ? b.depth : W - b.depth;
      }
    }
    return null;
  }

  // ------------------------------------------------------------------ drawing

  /** Distant towers of both cities. */
  drawFar(ctx: CanvasRenderingContext2D, cam: number, t: number): void {
    for (const f of this.far) this.drawFarTower(ctx, f, cam, t);
  }

  /** Everything in the ship's own layer, behind the ship. */
  drawNear(ctx: CanvasRenderingContext2D, cam: number, t: number): void {
    this.drawSludge(ctx, cam, t);
    for (const b of this.blocks) this.drawBlock(ctx, b, cam, t);
    for (const c of this.cables) this.drawCable(ctx, c, cam, t);
    for (const a of this.walkways) this.drawWalkway(ctx, a, cam);
    this.drawBridge(ctx, cam, t);
  }

  private drawFarTower(ctx: CanvasRenderingContext2D, f: FarTower, cam: number, t: number): void {
    const top = screenY(f.a1, cam, FAR_F);
    const bottom = screenY(f.a0, cam, FAR_F);
    if (bottom < -30 || top > H + 30) return;
    const zaun = f.style === 'zaun';
    const body = css(zaun ? PAL.zaunFar : PAL.pilFar);
    const edge = css(zaun ? PAL.zaunFarEdge : PAL.pilFarEdge);
    const y0 = Math.max(-40, top);
    px(ctx, f.x, y0, f.w, Math.min(H + 10, bottom) - y0, body);
    px(ctx, f.x + f.w - 1, y0, 1, Math.min(H + 10, bottom) - y0, edge);
    // ledges every few floors break up the flat slab
    for (let a = f.a0 + 40; a < f.a1 - 8; a += 40) {
      const y = screenY(a, cam, FAR_F);
      if (y > -2 && y < H + 2) px(ctx, f.x - 1, y, f.w + 2, 1, edge);
    }

    // tops
    const cx = f.x + f.w / 2;
    if (f.top === 'spire') {
      const sh = f.w * 1.6;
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
      px(ctx, f.x + f.w - 5, top - 7, 2, 7, edge);
    }

    // windows
    const lit = css(zaun ? PAL.zaunWindow : PAL.pilWindow, zaun ? 1 : 0.8);
    const on = zaun ? 0.16 : 0.12;
    let k = 0;
    for (let y = top + 4; y < Math.min(H, bottom) - 3; y += 6) {
      for (let x = f.x + 2; x < f.x + f.w - 3; x += 4) {
        const v = f.win[k++ % f.win.length];
        if (v >= on || y < -4) continue;
        if (zaun && Math.sin(t * 3 + v * 40) < -0.75) continue;
        px(ctx, x, y, 2, 2, lit);
      }
    }
  }

  /** Back wall of the sewer shaft; drawn after the haze so it stays dark. */
  drawSewerBack(ctx: CanvasRenderingContext2D, cam: number): void {
    const top = screenY(ZONE.sewerTop, cam, BACKWALL_F);
    if (top > H) return;
    const y0 = Math.max(0, top);
    px(ctx, 0, y0, W, H - y0, '#16121f');
    const mortar = '#0f0c16';
    for (let a = ZONE.sewerTop - 6; a > ZONE.sludge - 200; a -= 6) {
      const y = screenY(a, cam, BACKWALL_F);
      if (y < 0) continue;
      if (y > H) break;
      px(ctx, 0, y, W, 1, mortar);
      const off = (Math.round(a / 6) & 1) * 6;
      for (let x = off; x < W; x += 12) px(ctx, x, y - 5, 1, 5, mortar);
    }
    // two tunnel mouths with a sickly glow deep inside
    for (const [cx, a] of [[60, 120], [124, 210]] as const) {
      const cy = screenY(a, cam, BACKWALL_F);
      if (cy < -20 || cy > H + 20) continue;
      for (let dy = -10; dy <= 10; dy++) {
        const hw = Math.sqrt(Math.max(0, 100 - dy * dy)) * 1.3;
        px(ctx, cx - hw, cy + dy, hw * 2, 1, dy > 6 ? '#0b1410' : '#07060b');
      }
      px(ctx, cx - 6, cy + 4, 12, 3, css(PAL.sludgeDeep, 0.7));
    }
    if (top >= 0) px(ctx, 0, top, W, 2, css(PAL.sewerBrickHi));
  }

  private drawSludge(ctx: CanvasRenderingContext2D, cam: number, t: number): void {
    const y = screenY(ZONE.sludge, cam);
    if (y - 50 > H) return;
    // glow rising off the surface
    for (let k = 0; k < 12; k++) {
      px(ctx, 0, y - (k + 1) * 4, W, 4, css(PAL.sludge, 0.1 * (1 - k / 12)));
    }
    if (y > H) return;
    px(ctx, 0, y, W, H - y + 1, css(PAL.sludgeDeep));
    const surf = css(PAL.sludge);
    for (let x = 0; x < W; x += 2) {
      px(ctx, x, y + Math.round(Math.sin(x * 0.21 + t * 2.2)), 2, 2, surf);
    }
    for (let i = 0; i < 6; i++) {
      const bx = (i * 37 + 11) % W;
      const phase = (t * 0.7 + i * 0.37) % 1;
      if (phase < 0.25) px(ctx, bx, y + 6 - phase * 16, 2, 2, css(PAL.sludge, 0.8));
    }
  }

  private drawBlock(ctx: CanvasRenderingContext2D, b: Block, cam: number, t: number): void {
    const top = screenY(b.a1, cam);
    const bottom = screenY(b.a0, cam);
    if (bottom < -2 || top > H + 40) return;
    const x0 = b.side === 'L' ? 0 : W - b.depth;
    const x1 = x0 + b.depth;
    const inner = b.side === 'L' ? x1 - 1 : x0;
    const h = bottom - top;

    if (b.style === 'sewer') {
      px(ctx, x0, top, b.depth, h, css(PAL.sewerBrick));
      const mortar = css(PAL.sewerMortar);
      for (let a = Math.ceil(b.a0 / 4) * 4; a < b.a1; a += 4) {
        const y = screenY(a, cam);
        if (y < -4 || y > H + 4) continue;
        px(ctx, x0, y, b.depth, 1, mortar);
        const off = (Math.round(a / 4) & 1) * 4;
        for (let x = x0 + off; x < x1; x += 8) px(ctx, x, y - 3, 1, 3, mortar);
      }
      px(ctx, inner, top, 1, h, css(PAL.sewerBrickHi));
      if (b.pipe) {
        const pxX = b.side === 'L' ? x1 - 7 : x0 + 4;
        px(ctx, pxX, top, 3, h, css(PAL.pipe));
        px(ctx, pxX, top, 1, h, css(PAL.pipeHi));
        for (let a = Math.ceil(b.a0 / 20) * 20; a < b.a1; a += 20) {
          px(ctx, pxX - 1, screenY(a, cam), 5, 2, css(PAL.pipeHi));
        }
      }
      return;
    }

    if (b.style === 'zaun') {
      const body = css(PAL.zaunBody);
      const hi = css(PAL.zaunBodyHi);
      px(ctx, x0, top, b.depth, h, body);
      px(ctx, inner, top, 1, h, hi);
      px(ctx, x0, top, b.depth, 1, hi);
      // windows
      let k = 0;
      for (let a = b.a0 + 6; a < b.a1 - 4; a += 7) {
        const y = screenY(a, cam) - 3;
        if (y < -4 || y > H) { k += 8; continue; }
        for (let x = x0 + 3; x < x1 - 3; x += 5) {
          const v = b.win[k++ % b.win.length];
          if (v >= 0.32) continue;
          if (Math.sin(t * 2.5 + v * 50) < -0.85) continue;
          px(ctx, x, y, 2, 3, css(v < 0.05 ? PAL.zaunFire : PAL.zaunWindow));
        }
      }
      // ledge sticking out of the inner face
      const ly = screenY(b.a0 + 4, cam);
      px(ctx, b.side === 'L' ? x1 : x0 - 3, ly, 3, 1, hi);
      if (b.pipe) {
        const py = screenY(lerp(b.a0, b.a1, 0.45), cam);
        px(ctx, x0, py, b.depth, 2, css(PAL.pipe));
        px(ctx, x0, py, b.depth, 1, css(PAL.pipeHi));
      }
      if (b.roof === 'chimney') {
        const cx = b.side === 'L' ? x0 + b.depth * 0.4 : x1 - b.depth * 0.4 - 3;
        px(ctx, cx, top - 8, 3, 8, body);
        px(ctx, cx - 1, top - 9, 5, 1, hi);
      } else if (b.roof === 'glassDome') {
        const rr = Math.min(10, Math.floor(b.depth * 0.35));
        const cx = (x0 + x1) / 2;
        for (let dy = 0; dy < rr; dy++) {
          const hw = Math.sqrt(rr * rr - dy * dy);
          px(ctx, cx - hw, top - dy - 1, hw * 2, 1, css(PAL.glass));
        }
        for (let i = -1; i <= 1; i++) px(ctx, cx + i * rr * 0.5, top - rr * 0.85, 1, rr * 0.85, body);
        px(ctx, cx - 1, top - rr - 1, 2, 1, css(PAL.zaunWindow));
      }
      return;
    }

    // Piltover
    const stone = css(PAL.pilStone);
    const shade = css(PAL.pilShade);
    const trim = css(PAL.pilTrim);
    px(ctx, x0, top, b.depth, h, stone);
    const sw = Math.max(2, Math.round(b.depth * 0.25));
    px(ctx, b.side === 'L' ? x0 : x1 - sw, top, sw, h, shade);
    px(ctx, inner, top, 1, h, css(PAL.pilFarEdge));
    let k = 0;
    for (let a = b.a0; a < b.a1 - 6; a += 14) {
      const y = screenY(a, cam);
      if (y < -14 || y > H + 2) { k += 6; continue; }
      if (a > b.a0) px(ctx, x0, y, b.depth, 1, trim);
      for (let x = x0 + 4; x < x1 - 3; x += 6) {
        const v = b.win[k++ % b.win.length];
        const col = v < 0.25 ? css(PAL.pilWindow) : '#6a7890';
        px(ctx, x, y - 9, 2, 5, col);
        px(ctx, x, y - 10, 2, 1, shade);
      }
    }
    if (b.banner) {
      const bx = b.side === 'L' ? x1 : x0 - 3;
      px(ctx, bx, top + 6, 3, 11, '#9a3a34');
      px(ctx, bx, top + 6, 3, 1, trim);
      px(ctx, bx + 1, top + 17, 1, 1, '#9a3a34');
    }
    this.drawPilRoof(ctx, b, x0, x1, top, t);
  }

  private drawPilRoof(ctx: CanvasRenderingContext2D, b: Block, x0: number, x1: number, top: number, t: number): void {
    const trim = css(PAL.pilTrim);
    const cx = (x0 + x1) / 2;
    switch (b.roof) {
      case 'pitch': {
        const rh = Math.min(16, Math.round(b.depth * 0.5));
        for (let dy = 0; dy < rh; dy++) {
          const w = b.depth * (1 - dy / rh);
          px(ctx, b.side === 'L' ? x0 : x1 - w, top - dy - 1, w, 1, css(PAL.pilRoof));
        }
        px(ctx, x0, top - 1, b.depth, 1, trim);
        break;
      }
      case 'dome': {
        const rr = Math.min(10, Math.floor(b.depth * 0.35));
        px(ctx, cx - rr - 1, top - 2, rr * 2 + 2, 2, trim);
        for (let dy = 0; dy < rr; dy++) {
          const hw = Math.sqrt(rr * rr - dy * dy);
          px(ctx, cx - hw, top - dy - 3, hw * 2, 1, css(PAL.pilDome));
        }
        px(ctx, cx - 0.5, top - rr - 7, 1, 5, trim);
        break;
      }
      case 'spire': {
        const sh = 26;
        const base = Math.min(b.depth * 0.6, 14);
        for (let dy = 0; dy < sh; dy++) {
          const w = Math.max(1, base * (1 - dy / sh));
          px(ctx, cx - w / 2, top - dy - 1, w, 1, css(PAL.pilShade));
        }
        px(ctx, cx - 0.5, top - sh - 3, 1, 3, trim);
        break;
      }
      case 'clock': {
        const ccx = b.side === 'L' ? x1 - 9 : x0 + 9;
        const ccy = top + 9;
        const rr = 5;
        for (let dy = -rr; dy <= rr; dy++) {
          const hw = Math.sqrt(rr * rr - dy * dy);
          px(ctx, ccx - hw, ccy + dy, hw * 2, 1, Math.abs(dy) === rr ? trim : '#f0e6c8');
        }
        // hands: a slow minute hand, a static hour hand
        const ang = t * 0.4;
        for (let i = 1; i <= 3; i++) px(ctx, ccx + Math.cos(ang) * i, ccy + Math.sin(ang) * i, 1, 1, '#2a2218');
        px(ctx, ccx, ccy - 2, 1, 2, '#2a2218');
        break;
      }
      default:
        break;
    }
  }

  private drawCable(ctx: CanvasRenderingContext2D, c: Cable, cam: number, t: number): void {
    const y0 = screenY(c.alt, cam);
    if (y0 < -20 || y0 > H + 20) return;
    const sagAt = (x: number) => y0 + c.sag * (1 - ((x - W / 2) / (W / 2)) ** 2);
    for (let x = 0; x < W; x++) px(ctx, x, sagAt(x), 1, 1, '#101814');
    for (const it of c.items) {
      const y = sagAt(it.x);
      if (it.kind === 'lantern') {
        px(ctx, it.x, y + 1, 1, 2, '#101814');
        const on = Math.sin(t * 4 + it.x) > -0.9;
        px(ctx, it.x - 1, y + 3, 3, 2, on ? it.color : '#203028');
      } else {
        const sway = Math.round(Math.sin(t * 1.5 + it.x) * 0.6);
        px(ctx, it.x - 1 + sway, y + 1, 4, 5, it.color);
      }
    }
  }

  private drawWalkway(ctx: CanvasRenderingContext2D, alt: number, cam: number): void {
    const y = screenY(alt, cam);
    if (y < -10 || y > H + 10) return;
    px(ctx, 0, y, W, 2, css(PAL.pilStone));
    px(ctx, 0, y + 2, W, 1, css(PAL.pilShade));
    px(ctx, 0, y - 4, W, 1, css(PAL.pilTrim));
    for (let x = 2; x < W; x += 8) px(ctx, x, y - 3, 1, 3, css(PAL.pilTrim));
  }

  private drawBridge(ctx: CanvasRenderingContext2D, cam: number, t: number): void {
    const y = screenY(ZONE.bridge, cam);
    if (y < -20 || y > H + 40) return;
    const stone = css(PAL.bridgeStone);
    const lit = css(PAL.bridgeLit);
    // arch under the deck: thick at the piers, thin at the keystone
    for (let x = 0; x < W; x++) {
      const d = (x - W / 2) / (W / 2);
      const depth = 4 + 26 * d * d;
      px(ctx, x, y + 5, 1, depth, stone);
      px(ctx, x, y + 5 + depth, 1, 1, '#3c342c');
    }
    px(ctx, 0, y, W, 5, stone);
    px(ctx, 0, y, W, 1, lit);
    // balustrade
    px(ctx, 0, y - 4, W, 1, lit);
    for (let x = 0; x < W; x += 4) px(ctx, x, y - 3, 1, 3, stone);
    // lamps
    const lamp: RGB = PAL.bridgeLamp;
    for (const lx of [16, 58, 122, 164]) {
      px(ctx, lx, y - 12, 1, 12, '#2c2620');
      px(ctx, lx - 3, y - 17, 7, 7, css(lamp, 0.18 + 0.04 * Math.sin(t * 3 + lx)));
      px(ctx, lx - 1, y - 14, 3, 2, css(lamp));
    }
  }
}
