// Despite its name, ship_left_px.png is the one facing right (bowsprit on the right).
import shipUrl from '../../assets/ship_left_px.png';
import { pixelateImage } from './pixelate';
import { SHIP_X, SHIP_Y } from './world';

/** 'pixel': quantized to the game palette (default). 'original': the source PNG, smoothly scaled. */
export type ShipStyle = 'pixel' | 'original';

/** Drawn body width in logical pixels (a third of the 240 px wide source). */
export const SHIP_W = 80;

/** The player's airship: bobbing, rocking, and a spring-damped tilt. */
export class Ship {
  style: ShipStyle = 'pixel';
  private readonly img = new Image();
  private pixel: HTMLCanvasElement | null = null;
  private tilt = 0;
  private tiltV = 0;

  constructor() {
    this.img.onload = () => {
      this.pixel = pixelateImage(this.img, SHIP_W);
    };
    this.img.src = shipUrl;
  }

  setStyle(style: ShipStyle): void {
    this.style = style;
  }

  /** Kick the tilt spring; positive tips the bow down. */
  kick(v: number): void {
    this.tiltV += v;
  }

  update(dt: number): void {
    const steps = Math.min(4, Math.round(dt * 60));
    for (let i = 0; i < steps; i++) {
      this.tiltV += -this.tilt * 0.02;
      this.tiltV *= 0.92;
      this.tilt += this.tiltV;
      // never more than ~20°: the ship lurches, it does not capsize
      if (Math.abs(this.tilt) > 0.35) {
        this.tilt = Math.sign(this.tilt) * 0.35;
        this.tiltV *= -0.3;
      }
    }
  }

  /** Draws the ship; returns its screen box, or null while the sprite loads. */
  draw(ctx: CanvasRenderingContext2D, t: number, ox: number, oy: number): { x: number; y: number; w: number; h: number } | null {
    const src: CanvasImageSource | null = this.style === 'pixel' ? this.pixel : this.img.complete ? this.img : null;
    if (!src || !this.img.naturalWidth) return null;
    const w = this.style === 'pixel' ? this.pixel!.width : SHIP_W;
    const h = this.style === 'pixel' ? this.pixel!.height : Math.round((this.img.naturalHeight * SHIP_W) / this.img.naturalWidth);
    const x = Math.round(SHIP_X - w / 2 + ox);
    const y = Math.round(SHIP_Y - h / 2 + Math.sin(t * 3) * 2 + oy);
    const angle = this.tilt + Math.sin(t * 1.8) * 0.015;
    ctx.imageSmoothingEnabled = this.style === 'original';
    if (Math.abs(angle) < 0.004) {
      ctx.drawImage(src, x, y, w, h);
    } else {
      ctx.save();
      ctx.translate(x + w / 2, y + h / 2);
      ctx.rotate(angle);
      ctx.drawImage(src, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
    ctx.imageSmoothingEnabled = false;
    return { x, y, w, h };
  }
}
