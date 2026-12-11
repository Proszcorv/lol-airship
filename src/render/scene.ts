import type { Band } from '../game/types';
import { City, FAR_F, MID_F } from './city';
import { altAt, screenY, worldX, wrap, type Cam } from './draw';
import { Particles } from './particles';
import { mulberry32, range } from './random';
import { Ship, type ShipStyle } from './ship';
import { Sky } from './sky';
import { FORWARD_SPEED, H, W, ZONE } from './world';

interface Mote {
  x: number;
  alt: number;
  size: number;
  drift: number;
}

export interface SceneOptions {
  reducedMotion: boolean;
  onAltitude?: (meters: number) => void;
}

/**
 * The canvas scene: owns the camera (distance flown and altitude) and draws
 * the city around the ship, back to front.
 */
export class Scene {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly city = new City();
  private readonly sky = new Sky();
  private readonly ship = new Ship();
  private readonly fx = new Particles();
  private readonly motes: Mote[] = [];
  private readonly rand = Math.random;

  private readonly cam: Cam = { x: 0, alt: 0 };
  private target = 0;
  private t = 0;
  private flash = 0;
  private shake = 0;
  private puffTimer = 0;
  private last = 0;
  private frameDt = 1 / 60;
  /** Extra downward speed after a miss (m/s), decaying. */
  private fallV = 0;
  /** Seconds left of the choking engine after a miss. */
  private chokeTime = 0;

  constructor(canvas: HTMLCanvasElement, private readonly opts: SceneOptions) {
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas not supported');
    ctx.imageSmoothingEnabled = false;
    this.ctx = ctx;

    const r = mulberry32(3);
    for (let i = 0; i < 160; i++) {
      this.motes.push({ x: r() * (W + 8), alt: range(r, -60, ZONE.bridge), size: 1 + Math.floor(r() * 2), drift: range(r, 3, 9) });
    }
  }

  get altitude(): number {
    return this.cam.alt;
  }

  /** Smoothly climb (or sink) to `meters`. */
  setTarget(meters: number): void {
    this.target = Math.max(0, meters);
  }

  /** Jump without animation (e.g. restoring a finished day). */
  jumpTo(meters: number): void {
    this.target = this.cam.alt = Math.max(0, meters);
  }

  setShipStyle(style: ShipStyle): void {
    this.ship.setStyle(style);
  }

  /** Visual feedback for an answer. Altitude change is set separately. */
  feedback(band: Band): void {
    const rm = this.opts.reducedMotion;
    const cx = this.cam.x;
    const ca = this.cam.alt;
    const burst = (n: number, rgb: string, spreadX: number, up: number, life: number) => {
      for (let i = 0; i < n; i++) {
        this.fx.add({
          x: cx + (this.rand() - 0.5) * spreadX, alt: ca,
          vx: FORWARD_SPEED + (this.rand() - 0.5) * 160, va: this.rand() * up, ga: -110,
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
        if (!rm) this.shake = 5;
        this.ship.kick(rm ? 0.02 : 0.06);
        for (let i = 0; i < 18; i++) {
          this.fx.add({
            x: cx - 30 + this.rand() * 60, alt: ca + (this.rand() - 0.5) * 16,
            vx: (this.rand() - 0.5) * 30, va: 18 + this.rand() * 30, ga: 0,
            life: 1.3, size: 3 + this.rand() * 3, grow: 2, rgb: '90,90,90', alpha: 0.8,
          });
        }
        break;
      case 'miss':
        // the engine chokes: black smoke pours out, the ship drops hard,
        // then catches itself (the altitude ease pulls it back to target)
        if (!rm) this.shake = 8;
        this.ship.kick(rm ? 0.03 : 0.09);
        this.fallV = rm ? 60 : 230;
        this.chokeTime = 2.6;
        for (let i = 0; i < 30; i++) {
          this.fx.add({
            x: cx - 20 + this.rand() * 40, alt: ca + (this.rand() - 0.5) * 20,
            vx: (this.rand() - 0.5) * 40, va: 10 + this.rand() * 25, ga: 0,
            life: 2, size: 4 + this.rand() * 4, grow: 3, rgb: '24,22,22', alpha: 0.9,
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
    const { ctx, cam } = this;
    this.t += dt;
    this.frameDt = dt;
    const t = this.t;
    cam.x += FORWARD_SPEED * dt;
    cam.alt += (this.target - cam.alt) * (1 - Math.exp(-dt * 2.2));
    if (this.fallV > 1) {
      cam.alt = Math.max(-40, cam.alt - this.fallV * dt);
      this.fallV *= Math.exp(-dt * 2.4);
    }
    this.chokeTime = Math.max(0, this.chokeTime - dt);
    this.shake *= Math.exp(-dt * 6.3);
    this.city.update(cam);
    this.ship.update(dt);
    this.spawnAmbient(dt);
    this.fx.update(dt);

    const sx = (this.rand() - 0.5) * this.shake;
    const sy = (this.rand() - 0.5) * this.shake;

    this.sky.drawBackdrop(ctx, cam, t);
    this.city.drawFar(ctx, cam, t);
    this.sky.drawHaze(ctx, cam, FAR_F, 1.6);
    this.city.drawMid(ctx, cam, t);
    this.sky.drawHaze(ctx, cam, MID_F, 0.8);
    this.sky.drawRays(ctx, cam, t);
    this.city.drawSewerBack(ctx, cam);
    this.city.drawNear(ctx, cam, t, this.vent);
    this.drawMotes(cam, t);
    this.sky.drawSmog(ctx, cam);
    this.sky.drawClouds(ctx, cam, t);

    const box = this.ship.draw(ctx, t, sx, sy);
    if (box) {
      this.puffTimer -= dt;
      if (this.puffTimer <= 0) {
        const choking = this.chokeTime > 0;
        // a choking engine coughs in irregular bursts
        this.puffTimer = choking ? 0.04 + (this.rand() < 0.25 ? 0.3 : 0) : 0.12;
        // steam from the stern (left side, the ship faces right); black smoke while choking
        this.fx.add({
          x: worldX(box.x + 10, cam), alt: altAt(box.y + box.h * 0.6, cam),
          vx: -8 - this.rand() * 10, va: 9 + this.rand() * 12, ga: 0,
          life: choking ? 2.2 : 1.2, size: choking ? 3 + this.rand() * 3 : 2 + this.rand() * 2, grow: choking ? 3.4 : 2.4,
          rgb: choking ? '22,20,20' : '240,240,235', alpha: choking ? 0.85 : 0.7,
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

    this.opts.onAltitude?.(cam.alt);
  }

  /** Smog motes: they drift with the wind and stream past as the ship flies. */
  private drawMotes(cam: Cam, t: number): void {
    for (const m of this.motes) {
      const y = screenY(m.alt, cam);
      if (y < 0 || y > H) continue;
      const x = wrap(m.x - cam.x + t * m.drift, W + 8) - 4;
      const a = m.alt < ZONE.sewerTop ? 0.18 : 0.28;
      this.ctx.fillStyle = `rgba(120,220,140,${a})`;
      this.ctx.fillRect(Math.round(x), Math.round(y), m.size * 2, m.size);
    }
  }

  private spawnAmbient(dt: number): void {
    const cam = this.cam;
    // drips from the sewer vault
    if (cam.alt < ZONE.sewerTop + 150 && this.rand() < dt * 5) {
      this.fx.add({
        x: worldX(this.rand() * W, cam), alt: ZONE.sewerTop - range(this.rand, 15, 45),
        vx: 0, va: 0, ga: -260,
        life: 1.6, size: 1, grow: 0, rgb: '150,230,170', alpha: 0.85,
      });
    }
  }

  /** Chimney tops reported while drawing; they puff thick smoke now and then. */
  private readonly vent = (sx: number, sy: number): void => {
    if (sx < -10 || sx > W + 10 || sy < -10 || sy > H + 10) return;
    if (this.rand() > this.frameDt * 1.6) return;
    const dark = this.rand() < 0.6;
    this.fx.add({
      x: worldX(sx, this.cam), alt: altAt(sy, this.cam), vx: -6 + (this.rand() - 0.5) * 6, va: 12 + this.rand() * 8, ga: 0,
      life: 3.2, size: 3, grow: 3.2, rgb: dark ? '58,60,58' : '120,130,122', alpha: dark ? 0.55 : 0.4,
    });
  };
}
