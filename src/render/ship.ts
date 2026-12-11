import shipPxUrl from '../../assets/ship_right_px.png';
import shipDetailedUrl from '../../assets/ship_right.png';
import { SHIP_Y, W } from './world';

export type ShipStyle = 'px' | 'detailed';

/** Drawn width in logical pixels (half the pixel sprite's 240 px width). */
export const SHIP_W = 120;

function load(url: string): HTMLImageElement {
  const img = new Image();
  img.src = url;
  return img;
}

/** The player's airship: bobbing, rocking, and a spring-damped tilt. */
export class Ship {
  style: ShipStyle = 'px';
  private readonly images: Partial<Record<ShipStyle, HTMLImageElement>> = {};
  private tilt = 0;
  private tiltV = 0;

  constructor() {
    this.images.px = load(shipPxUrl);
  }

  setStyle(style: ShipStyle): void {
    this.style = style;
    // The detailed sprite is ~1 MB, so it is only fetched when asked for.
    if (style === 'detailed' && !this.images.detailed) this.images.detailed = load(shipDetailedUrl);
  }

  /** Kick the tilt spring (radians per frame-ish); positive tips the bow down. */
  kick(v: number): void {
    this.tiltV += v;
  }

  update(dt: number): void {
    const steps = Math.min(4, Math.round(dt * 60));
    for (let i = 0; i < steps; i++) {
      this.tiltV += -this.tilt * 0.02;
      this.tiltV *= 0.92;
      this.tilt += this.tiltV;
    }
  }

  /** Returns the drawn box (top-left and size) or null if the sprite is not ready. */
  draw(ctx: CanvasRenderingContext2D, t: number, ox: number, oy: number): { x: number; y: number; w: number; h: number } | null {
    const img = this.images[this.style] ?? this.images.px;
    if (!img || !img.complete || !img.naturalWidth) return null;
    const w = SHIP_W;
    const h = Math.round((img.naturalHeight * w) / img.naturalWidth);
    const x = W / 2 - w / 2 + ox;
    const y = SHIP_Y - h / 2 + Math.sin(t * 3) * 2.5 + oy;
    ctx.save();
    ctx.translate(Math.round(x + w / 2), Math.round(y + h / 2));
    ctx.rotate(this.tilt + Math.sin(t * 1.8) * 0.02);
    ctx.imageSmoothingEnabled = this.style === 'detailed';
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
    ctx.imageSmoothingEnabled = false;
    return { x, y, w, h };
  }
}
