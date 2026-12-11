import { colorAt, css, valueAt } from './color';
import { altAt, px, screenY, wrap, type Cam } from './draw';
import { mulberry32, range } from './random';
import { BACKDROP, H, HAZE, HAZE_ALPHA, MAX_W, SMOG, W, ZONE } from './world';

interface Cloud {
  x: number;
  alt: number;
  w: number;
  drift: number;
  far: boolean;
}

interface Star {
  x: number;
  y: number;
  phase: number;
}

const BACKDROP_F = 0.6;

/** Strength of the light shafts by camera altitude: only inside Zaun. */
const RAYS: (readonly [number, number])[] = [
  [250, 0],
  [450, 0.6],
  [900, 1],
  [1060, 0],
];
const SUN_F = 0.3;
/** Clouds wrap around a strip this wide (pixels). */
const CLOUD_LOOP = MAX_W + 200;

/** Backdrop gradient, sun, stars, clouds and the haze/smog veils. */
export class Sky {
  private readonly clouds: Cloud[] = [];
  private readonly stars: Star[] = [];

  constructor(seed = 99) {
    const r = mulberry32(seed);
    for (let i = 0; i < 95; i++) {
      this.clouds.push({
        x: r() * CLOUD_LOOP,
        alt: range(r, ZONE.cloudLow, ZONE.cloudHigh),
        w: range(r, 26, 80),
        drift: range(r, 1, 4),
        far: r() < 0.45,
      });
    }
    for (let i = 0; i < 135; i++) {
      this.stars.push({ x: Math.floor(r() * MAX_W), y: Math.floor(r() * H * 0.8), phase: r() * 10 });
    }
  }

  drawBackdrop(ctx: CanvasRenderingContext2D, cam: Cam, t: number): void {
    for (let y = 0; y < H; y += 2) {
      px(ctx, 0, y, W, 2, css(colorAt(BACKDROP, altAt(y, cam, BACKDROP_F))));
    }
    const a = Math.min(1, Math.max(0, (cam.alt - ZONE.starsFrom) / 400));
    if (a > 0) {
      for (const s of this.stars) {
        if (Math.sin(t * 1.8 + s.phase) > -0.3) px(ctx, s.x, s.y, 1, 1, `rgba(255,255,255,${a.toFixed(3)})`);
      }
    }
    const sunY = screenY(2050, cam, SUN_F);
    if (sunY > -40 && sunY < H + 40) {
      const sx = 250;
      px(ctx, sx - 3, sunY + 3, 28, 16, 'rgba(255,230,163,0.33)');
      px(ctx, sx + 3, sunY - 3, 16, 28, 'rgba(255,230,163,0.33)');
      px(ctx, sx, sunY, 22, 22, '#ffe6a3');
    }
  }

  /**
   * Veil laid over a depth layer so it reads as distant: green smog low,
   * warm air high. `f` is that layer's parallax, `mult` scales the strength.
   */
  drawHaze(ctx: CanvasRenderingContext2D, cam: Cam, f: number, mult: number): void {
    for (let y = 0; y < H; y += 2) {
      const alt = altAt(y, cam, f);
      const alpha = valueAt(HAZE_ALPHA, alt) * mult;
      if (alpha > 0.01) px(ctx, 0, y, W, 2, css(colorAt(HAZE, alt), Math.min(0.9, alpha)));
    }
  }

  /** Slanted shafts of daylight falling into Zaun from the gaps above. */
  drawRays(ctx: CanvasRenderingContext2D, cam: Cam, t: number): void {
    const k = valueAt(RAYS, cam.alt);
    if (k < 0.01) return;
    const loop = W + 160;
    for (let i = 0; i < 4; i++) {
      const w = 18 + ((i * 13) % 20);
      const x0 = wrap(i * 101 - cam.x * 0.25, loop) - 80;
      const flicker = 0.75 + 0.25 * Math.sin(t * 0.4 + i * 1.7);
      for (let y = 0; y < H; y += 2) {
        const fade = 1 - y / H;
        const a = 0.09 * k * flicker * fade;
        if (a < 0.005) break;
        px(ctx, x0 + y * 0.45, y, w, 2, `rgba(255,240,200,${a.toFixed(3)})`);
      }
    }
  }

  /** Green smog in front of the near city. It ends at the border slab. */
  drawSmog(ctx: CanvasRenderingContext2D, cam: Cam): void {
    for (let y = 0; y < H; y += 2) {
      const k = valueAt(SMOG, altAt(y, cam));
      if (k > 0.01) px(ctx, 0, y, W, 2, `rgba(60,150,85,${(k * 0.22).toFixed(3)})`);
    }
  }

  drawClouds(ctx: CanvasRenderingContext2D, cam: Cam, t: number): void {
    for (const pass of [true, false]) {
      for (const c of this.clouds) {
        if (c.far !== pass) continue;
        const f = c.far ? 0.7 : 1.1;
        const x = wrap(c.x - cam.x * f - t * c.drift, CLOUD_LOOP) - 100;
        const y = screenY(c.alt, cam, f);
        if (y < -30 || y > H + 30) continue;
        const a = c.far ? 0.55 : 0.95;
        const w = c.far ? c.w * 0.7 : c.w;
        px(ctx, x, y, w, 8, `rgba(246,243,236,${a})`);
        px(ctx, x + 6, y - 5, w * 0.6, 6, `rgba(255,255,255,${a})`);
        px(ctx, x + w * 0.45, y - 8, w * 0.3, 5, `rgba(255,255,255,${a})`);
        px(ctx, x + 4, y + 8, w - 8, 3, `rgba(205,200,190,${a})`);
      }
    }
  }
}
