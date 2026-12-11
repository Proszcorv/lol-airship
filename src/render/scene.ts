import type { Band } from '../game/types';
import { City, FAR_F, MID_F } from './city';
import { Dock } from './dock';
import { altAt, screenY, worldX, wrap, type Cam } from './draw';
import { Particles } from './particles';
import { mulberry32, range } from './random';
import { Ship, type ShipStyle } from './ship';
import { Sky } from './sky';
import { FORWARD_SPEED, H, MAX_W, setViewWidth, SHIP_X, W, ZONE } from './world';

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
  readonly dock = new Dock();
  private readonly rand = Math.random;

  private readonly cam: Cam = { x: 0, alt: 0 };
  private target = 0;
  private t = 0;
  private flash = 0;
  private flashRgb = '120,210,255';
  private shake = 0;
  private puffTimer = 0;
  private last = 0;
  private frameDt = 1 / 60;
  /** Extra downward speed after a miss (m/s), decaying. */
  private fallV = 0;
  /** Seconds left of the choking engine after a miss. */
  private chokeTime = 0;
  /** Extra upward speed after a good answer (m/s), decaying: the ship surges past its target and settles. */
  private liftV = 0;
  private lastAlt = 0;
  /** Forward speed now and the one it eases to (0 while moored at the dock). */
  private speed = 0;
  private cruise = 0;
  /** Seconds left of the golden wake after an exact hit. */
  private glitter = 0;
  /** How fast the camera eases to the target altitude (higher: snappier). */
  private ease = 2.2;
  /** Vertical speed of the takeoff spring (m/s). */
  private climbV = 0;
  /** Endless loss: the ship slides down into the sludge (screen px). */
  private sinking = false;
  private sinkDepth = 0;
  private sinkV = 0;
  /** Fireworks still to go off after an exact hit: seconds from now, offset from the ship. */
  private fireworks: { at: number; dx: number; dalt: number; rgb: string }[] = [];

  constructor(canvas: HTMLCanvasElement, private readonly opts: SceneOptions) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas not supported');
    this.ctx = ctx;
    this.resize(W);

    const r = mulberry32(3);
    for (let i = 0; i < 160; i++) {
      this.motes.push({ x: r() * (MAX_W + 8), alt: range(r, -60, ZONE.bridge), size: 1 + Math.floor(r() * 2), drift: range(r, 3, 9) });
    }
  }

  get altitude(): number {
    return this.cam.alt;
  }

  /** Smoothly climb (or sink) to `meters`. */
  setTarget(meters: number, ease = 2.2): void {
    this.target = Math.max(0, meters);
    this.ease = ease;
  }

  /** Jump without animation (e.g. restoring a finished day). */
  jumpTo(meters: number): void {
    this.target = this.cam.alt = Math.max(0, meters);
  }

  /** Change the logical width (the height stays 180). */
  resize(width: number): void {
    setViewWidth(width);
    const c = this.ctx.canvas;
    if (c.width !== W) c.width = W;
    if (c.height !== H) c.height = H;
    this.ctx.imageSmoothingEnabled = false;
  }

  /** Cast off from the dock and start flying forward. */
  launch(): void {
    this.dock.gangway = false;
    this.dock.finishBoarding();
    this.cruise = FORWARD_SPEED;
  }

  /** Put the ship back at a (new) dock in the sewer, at rest. Meant to happen behind a fade. */
  returnToDock(): void {
    this.dock.origin = this.cam.x;
    this.dock.hidden = false;
    this.dock.gangway = true;
    this.dock.finishBoarding();
    this.speed = this.cruise = 0;
    this.liftV = this.fallV = this.chokeTime = 0;
    this.jumpTo(0);
    this.sinking = false;
    this.sinkDepth = this.sinkV = 0;
    this.ease = 2.2;
    this.lastAlt = 0;
  }

  /** Fly on without the dock (dev shortcuts). */
  cruiseNow(): void {
    this.launch();
    this.speed = FORWARD_SPEED;
    this.dock.hidden = true;
  }

  setShipStyle(style: ShipStyle): void {
    this.ship.setStyle(style);
  }

  /** Visual feedback for an answer. Altitude change is set separately. */
  feedback(band: Band, combo = 0): void {
    const rm = this.opts.reducedMotion;
    const cx = this.cam.x;
    const ca = this.cam.alt;
    // every answer in a combo makes the celebration bigger
    const more = 1 + 0.35 * Math.max(0, combo - 1);
    const burst = (n: number, rgb: string, spreadX: number, up: number, life: number) => {
      for (let i = 0; i < Math.round(n * more); i++) {
        this.fx.add({
          x: cx + (this.rand() - 0.5) * spreadX, alt: ca,
          vx: FORWARD_SPEED + (this.rand() - 0.5) * 160, va: this.rand() * up, ga: -110,
          life, size: 2, grow: 0, rgb, alpha: 1,
        });
      }
    };
    switch (band) {
      case 'perfect': {
        // the exact value: rare, so it gets the full show — a white-gold
        // flash, a huge surge, fireworks all over the sky and a glittering
        // golden wake behind the ship for a few seconds
        if (!rm) {
          this.flash = 1.6;
          this.flashRgb = '255,240,200';
        }
        this.liftV = 420;
        burst(70, '255,215,110', 10, 230, 1.3);
        burst(50, '255,255,255', 30, 200, 1);
        burst(40, '140,220,255', 60, 160, 1.2);
        this.ring(70, '255,235,160');
        this.glitter = 3.5;
        const colors = ['255,215,110', '140,220,255', '255,120,170', '170,255,150', '255,255,255', '200,150,255'];
        for (let i = 0; i < 9; i++) {
          this.fireworks.push({
            at: 0.25 + i * 0.22 + this.rand() * 0.1,
            dx: 40 + this.rand() * (W - 60) - SHIP_X,
            dalt: 40 + this.rand() * 160,
            rgb: colors[i % colors.length],
          });
        }
        break;
      }
      case 'great':
        if (!rm) {
          this.flash = 1;
          this.flashRgb = '120,210,255';
        }
        this.liftV = 260;
        burst(50, '140,220,255', 10, 190, 1);
        burst(26, '255,255,255', 30, 150, 0.8);
        burst(22, '255,215,110', 60, 120, 1.1);
        this.ring(46, '140,220,255');
        break;
      case 'good':
        if (!rm) {
          this.flash = 0.45;
          this.flashRgb = '255,210,110';
        }
        this.liftV = 160;
        burst(34, '255,215,110', 40, 130, 0.9);
        burst(10, '255,255,230', 30, 100, 0.7);
        this.ring(30, '255,215,110');
        break;
      case 'ok':
        this.liftV = 70;
        burst(12, '240,235,220', 30, 70, 0.6);
        break;
      case 'bad':
        if (!rm) this.shake = 5;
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
    this.speed += (this.cruise - this.speed) * (1 - Math.exp(-dt * 0.9));
    cam.x += this.speed * dt;
    if (this.ease < 1) {
      // takeoff: a critically damped spring, so the ship eases into the
      // climb instead of leaping off the dock
      const w = this.ease * 1.6;
      this.climbV += (w * w * (this.target - cam.alt) - 2 * w * this.climbV) * dt;
      cam.alt += this.climbV * dt;
    } else {
      this.climbV = 0;
      cam.alt += (this.target - cam.alt) * (1 - Math.exp(-dt * this.ease));
    }
    if (this.sinking) {
      this.sinkV = Math.min(40, this.sinkV + dt * 18);
      this.sinkDepth = Math.min(110, this.sinkDepth + this.sinkV * dt);
    }
    if (this.liftV > 1) {
      cam.alt += this.liftV * dt;
      this.liftV *= Math.exp(-dt * 2.2);
    }
    this.spawnWind(dt);
    this.spawnCelebration(dt);
    this.dock.update(dt);
    if (this.fallV > 1) {
      cam.alt = Math.max(-40, cam.alt - this.fallV * dt);
      this.fallV *= Math.exp(-dt * 2.4);
    }
    this.chokeTime = Math.max(0, this.chokeTime - dt);
    this.shake *= Math.exp(-dt * 6.3);
    this.city.update(cam);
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
    this.dock.draw(ctx, cam, t);
    this.drawMotes(cam, t);
    this.sky.drawSmog(ctx, cam);
    this.sky.drawClouds(ctx, cam, t);

    const box = this.ship.draw(ctx, t, sx, sy + this.sinkDepth);
    if (this.sinking) this.drawSinking(t, box);
    if (box && this.sinkDepth < 50) {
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
      ctx.fillStyle = `rgba(${this.flashRgb},${(this.flash * 0.35).toFixed(3)})`;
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
      const x = wrap(m.x - cam.x + t * m.drift, MAX_W + 8) - 4;
      if (x > W + 4) continue;
      const a = m.alt < ZONE.sewerTop ? 0.18 : 0.28;
      this.ctx.fillStyle = `rgba(120,220,140,${a})`;
      this.ctx.fillRect(Math.round(x), Math.round(y), m.size * 2, m.size);
    }
  }

  /** Endless is lost: the engine dies and the ship sinks into the sludge. */
  sinkAway(): void {
    this.setTarget(0);
    this.sinking = true;
    this.sinkV = 4;
    this.chokeTime = 6;
    this.cruise = FORWARD_SPEED * 0.3;
    if (!this.opts.reducedMotion) this.shake = 6;
  }

  /** The sludge closes over the sinking ship; bubbles rise where it went down. */
  private drawSinking(t: number, box: { x: number; y: number; w: number; h: number } | null): void {
    this.city.drawSludge(this.ctx, this.cam, t);
    if (!box || this.rand() > this.frameDt * 30) return;
    const surface = screenY(ZONE.sludge, this.cam);
    if (box.y + box.h < surface) return;
    this.fx.add({
      x: worldX(box.x + this.rand() * box.w, this.cam), alt: ZONE.sludge + 1,
      vx: this.speed, va: 6 + this.rand() * 10, ga: 0,
      life: 0.5 + this.rand() * 0.5, size: 1 + Math.round(this.rand() * 2), grow: 1.5, rgb: '170,255,140', alpha: 0.9,
    });
  }

  /** Fireworks and the golden wake after an exact hit. */
  private spawnCelebration(dt: number): void {
    for (const f of this.fireworks) f.at -= dt;
    for (const f of this.fireworks.filter((f) => f.at <= 0)) {
      const x = this.cam.x + f.dx;
      const alt = this.cam.alt + f.dalt;
      const n = 36;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + this.rand() * 0.2;
        const v = 55 + this.rand() * 35;
        this.fx.add({
          x, alt, vx: this.speed + Math.cos(a) * v, va: Math.sin(a) * v * 1.6, ga: -40,
          life: 1.1 + this.rand() * 0.6, size: this.rand() < 0.3 ? 3 : 2, grow: -0.8, rgb: f.rgb, alpha: 1,
        });
      }
      // a white core flash
      this.fx.add({ x, alt, vx: this.speed, va: 0, ga: 0, life: 0.15, size: 5, grow: -10, rgb: '255,255,255', alpha: 1 });
    }
    this.fireworks = this.fireworks.filter((f) => f.at > 0);

    if (this.glitter > 0) {
      this.glitter -= dt;
      for (let n = dt * 70; n > 0; n--) {
        if (n < 1 && this.rand() > n) break;
        this.fx.add({
          x: this.cam.x - 30 + (this.rand() - 0.5) * 14, alt: this.cam.alt + (this.rand() - 0.5) * 30,
          vx: this.speed - 20 - this.rand() * 20, va: -10 - this.rand() * 20, ga: 0,
          life: 0.9, size: 1, grow: 0, rgb: this.rand() < 0.5 ? '255,225,140' : '255,255,255', alpha: 1,
        });
      }
    }
  }

  /** A ring of sparks bursting out around the ship. */
  private ring(n: number, rgb: string): void {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.fx.add({
        x: this.cam.x + Math.cos(a) * 6, alt: this.cam.alt + Math.sin(a) * 10,
        vx: this.speed + Math.cos(a) * 110, va: Math.sin(a) * 170, ga: 0,
        life: 0.55, size: 1, grow: 0, rgb, alpha: 1,
      });
    }
  }

  /** Wind streaks rushing past while the ship climbs fast. */
  private spawnWind(dt: number): void {
    const v = (this.cam.alt - this.lastAlt) / Math.max(dt, 1e-3);
    this.lastAlt = this.cam.alt;
    if (v < 70) return;
    const rate = Math.min(60, (v - 70) * 0.35);
    for (let n = rate * dt; n > 0; n--) {
      if (n < 1 && this.rand() > n) break;
      this.fx.add({
        x: worldX(this.rand() * W, this.cam), alt: this.cam.alt + 60 + this.rand() * 120,
        vx: this.speed, va: 0, ga: 0,
        life: 0.6, size: 1, grow: 0, tall: 6 + this.rand() * 10, rgb: '235,245,255', alpha: 0.55,
      });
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
