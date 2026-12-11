import { px, screenX, screenY, type Cam } from './draw';
import { H, W } from './world';

/**
 * Particles live in world space (x in pixels of the ship's layer, alt in
 * meters) so they stay behind as the ship flies and climbs past them.
 */
export interface Particle {
  x: number;
  alt: number;
  vx: number;   // px / s
  va: number;   // m / s (positive = up)
  ga: number;   // m / s^2 added to va (negative = falls)
  life: number; // seconds left
  maxLife: number;
  size: number;
  grow: number; // px / s
  rgb: string;  // "r,g,b"
  alpha: number;
  /** Height as a multiple of size (wind streaks are tall and thin). */
  tall?: number;
}

export class Particles {
  private readonly list: Particle[] = [];

  add(p: Omit<Particle, 'maxLife'>): void {
    if (this.list.length > 1400) return;
    this.list.push({ ...p, maxLife: p.life });
  }

  update(dt: number): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.va += p.ga * dt;
      p.x += p.vx * dt;
      p.alt += p.va * dt;
      p.size += p.grow * dt;
      p.life -= dt;
      if (p.life <= 0) this.list.splice(i, 1);
    }
  }

  draw(ctx: CanvasRenderingContext2D, cam: Cam): void {
    for (const p of this.list) {
      const y = screenY(p.alt, cam);
      const x = screenX(p.x, cam);
      if (y < -10 || y > H + 10 || x < -10 || x > W + 10) continue;
      const a = Math.max(0, p.life / p.maxLife) * p.alpha;
      const h = p.size * (p.tall ?? 1);
      px(ctx, x - p.size / 2, y - h / 2, p.size, h, `rgba(${p.rgb},${a.toFixed(3)})`);
    }
  }
}
