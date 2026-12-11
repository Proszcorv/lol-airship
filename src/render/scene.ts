import type { Band } from '../game/types';
import { City } from './city';
import { altAt, screenY } from './draw';
import { Particles } from './particles';
import { mulberry32, range } from './random';
import { Ship, type ShipStyle } from './ship';
import { Sky } from './sky';
import { H, W, ZONE } from './world';

interface Mote {
  x: number;
  alt: number;
  size: number;
  speed: number;
}

export interface SceneOptions {
  reducedMotion: boolean;
  onAltitude?: (meters: number) => void;
}

/**
 * The canvas scene: owns the camera altitude and draws the vertical city
 * around the ship, back to front.
 */
export class Scene {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly city = new City();
  private readonly sky = new Sky();
  private readonly ship = new Ship();
  private readonly fx = new Particles();
  private readonly motes: Mote[] = [];
  private readonly rand = Math.random;

  private alt = 0;
  private target = 0;
  private t = 0;
  private flash = 0;
  private shake = 0;
  private puffTimer = 0;
  private last = 0;

  constructor(canvas: HTMLCanvasElement, private readonly opts: SceneOptions) {
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas not supported');
    ctx.imageSmoothingEnabled = false;
    this.ctx = ctx;

    const r = mulberry32(3);
    for (let i = 0; i < 120; i++) {
      this.motes.push({ x: r() * W, alt: range(r, -50, ZONE.bridge), size: 1 + Math.floor(r() * 2), speed: range(r, 3, 9) });
    }
  }

  get altitude(): number {
    return this.alt;
  }

  /** Smoothly climb (or sink) to `meters`. */
  setTarget(meters: number): void {
    this.target = Math.max(0, meters);
  }

  /** Jump without animation (e.g. restoring a finished day). */
  jumpTo(meters: number): void {
    this.target = this.alt = Math.max(0, meters);
  }

  setShipStyle(style: ShipStyle): void {
    this.ship.setStyle(style);
  }

  /** Visual feedback for an answer. Altitude change is set separately. */
  feedback(band: Band): void {
    const rm = this.opts.reducedMotion;
    const cx = W / 2;
    const ca = this.alt;
    const burst = (n: number, rgb: string, spreadX: number, up: number, life: number) => {
      for (let i = 0; i < n; i++) {
        this.fx.add({
          x: cx + (this.rand() - 0.5) * spreadX, alt: ca,
          vx: (this.rand() - 0.5) * 160, va: this.rand() * up, ga: -110,
          life, size: 2, grow: 0, rgb, alpha: 1,
        });
      }
    };
    switch (band) {
      case 'perfect':
        if (!rm) this.flash = 1;
        burst(40, '140,220,255', 10, 150, 0.85);
        this.ship.kick(-0.01);
        break;
      case 'good':
        burst(16, '255,215,110', 40, 90, 0.7);
        break;
      case 'ok':
        burst(6, '240,235,220', 30, 50, 0.5);
        break;
      case 'bad':
        if (!rm) this.shake = 6;
        this.ship.kick(rm ? 0.02 : 0.06);
        for (let i = 0; i < 18; i++) {
          this.fx.add({
            x: cx - 30 + this.rand() * 60, alt: ca + (this.rand() - 0.5) * 10,
            vx: (this.rand() - 0.5) * 50, va: 18 + this.rand() * 30, ga: 0,
            life: 1.2, size: 3 + this.rand() * 3, grow: 2, rgb: '90,90,90', alpha: 0.8,
          });
        }
        break;
    }
  }

  start(): void {
    const loop = (now: number) => {
      const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 1 / 60;
      this.last = now;
      this.frame(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  private frame(dt: number): void {
    this.t += dt;
    this.alt += (this.target - this.alt) * (1 - Math.exp(-dt * 2.2));
    this.shake *= Math.exp(-dt * 6.3);
    this.ship.update(dt);
    this.spawnAmbient(dt);
    this.fx.update(dt);

    const { ctx, t } = this;
    const cam = this.alt;
    const sx = (this.rand() - 0.5) * this.shake;
    const sy = (this.rand() - 0.5) * this.shake;

    this.sky.drawBackdrop(ctx, cam, t);
    this.city.drawFar(ctx, cam, t);
    this.sky.drawHaze(ctx, cam);
    this.city.drawSewerBack(ctx, cam);
    this.city.drawNear(ctx, cam, t);
    this.drawMotes(dt, cam);
    this.sky.drawSmog(ctx, cam);
    this.sky.drawClouds(ctx, cam, dt);

    const box = this.ship.draw(ctx, t, sx, sy);
    if (box) {
      this.puffTimer -= dt;
      if (this.puffTimer <= 0) {
        this.puffTimer = 0.12;
        // steam from the stern (left side, the ship faces right)
        this.fx.add({
          x: box.x + 18, alt: altAt(box.y + box.h * 0.62, cam),
          vx: -20 - this.rand() * 18, va: 9 + this.rand() * 12, ga: 0,
          life: 1, size: 2 + this.rand() * 2, grow: 2.4, rgb: '240,240,235', alpha: 0.7,
        });
      }
    }
    this.fx.draw(ctx, cam);

    if (this.flash > 0) {
      ctx.fillStyle = `rgba(120,210,255,${(this.flash * 0.35).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
      this.flash *= Math.exp(-dt * 7.7);
      if (this.flash < 0.02) this.flash = 0;
    }

    this.opts.onAltitude?.(cam);
  }

  private drawMotes(dt: number, cam: number): void {
    for (const m of this.motes) {
      m.x += m.speed * dt;
      if (m.x > W + 4) m.x = -4;
      const y = screenY(m.alt, cam);
      if (y < 0 || y > H) continue;
      const a = m.alt < ZONE.sewerTop ? 0.18 : 0.28;
      this.ctx.fillStyle = `rgba(120,220,140,${a})`;
      this.ctx.fillRect(Math.round(m.x), Math.round(y), m.size * 2, m.size);
    }
  }

  private spawnAmbient(dt: number): void {
    const cam = this.alt;
    // drips running down the sewer walls
    if (cam < ZONE.sewerTop + 120 && this.rand() < dt * 4) {
      const side = this.rand() < 0.5 ? 'L' : 'R';
      const a = cam + range(this.rand, -40, 160);
      const edge = this.city.wallEdge(side, a);
      if (edge !== null) {
        this.fx.add({
          x: side === 'L' ? edge + 0.5 : edge - 1.5, alt: a, vx: 0, va: 0, ga: -260,
          life: 1.4, size: 1, grow: 0, rgb: '150,230,170', alpha: 0.85,
        });
      }
    }
    // chimney smoke in Zaun
    for (const c of this.city.chimneys) {
      const y = screenY(c.alt, cam);
      if (y < -30 || y > H + 30) continue;
      if (this.rand() < dt * 2.5) {
        this.fx.add({
          x: c.x + 1.5, alt: c.alt, vx: (this.rand() - 0.5) * 8, va: 10 + this.rand() * 6, ga: 0,
          life: 2.6, size: 2, grow: 2.2, rgb: '130,160,140', alpha: 0.4,
        });
      }
    }
  }
}
