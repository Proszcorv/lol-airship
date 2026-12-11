// Despite its name, ship_left_px.png is the one facing right (bowsprit on the right).
import shipUrl from '../../assets/ship_left_px.png';
import { pixelateImage } from './pixelate';
import { SHIP_X, SHIP_Y } from './world';

/** 'pixel': quantized to the game palette (default). 'original': the source PNG, smoothly scaled. */
export type ShipStyle = 'pixel' | 'original';

/** Drawn body width in logical pixels (a third of the 240 px wide source). */
export const SHIP_W = 80;

/** The player's airship. It only bobs up and down; it never tilts. */
export class Ship {
  style: ShipStyle = 'pixel';
  private readonly img = new Image();
  private pixel: HTMLCanvasElement | null = null;

  constructor() {
    this.img.onload = () => {
      this.pixel = pixelateImage(this.img, SHIP_W);
    };
    this.img.src = shipUrl;
  }

  setStyle(style: ShipStyle): void {
    this.style = style;
  }

  /** Draws the ship; returns its screen box, or null while the sprite loads. */
  draw(ctx: CanvasRenderingContext2D, t: number, ox: number, oy: number): { x: number; y: number; w: number; h: number } | null {
    const src: CanvasImageSource | null = this.style === 'pixel' ? this.pixel : this.img.complete ? this.img : null;
    if (!src || !this.img.naturalWidth) return null;
    const w = this.style === 'pixel' ? this.pixel!.width : SHIP_W;
    const h = this.style === 'pixel' ? this.pixel!.height : Math.round((this.img.naturalHeight * SHIP_W) / this.img.naturalWidth);
    const x = Math.round(SHIP_X - w / 2 + ox);
    const y = Math.round(SHIP_Y - h / 2 + Math.sin(t * 3) * 2 + oy);
    ctx.imageSmoothingEnabled = this.style === 'original';
    ctx.drawImage(src, x, y, w, h);
    ctx.imageSmoothingEnabled = false;
    return { x, y, w, h };
  }
}
