import { SHIP_Y } from './world';

/** Pixel-snapped rectangle fill. */
export function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/**
 * World altitude (m) to screen row. `f` is the parallax factor: 1 for the
 * layer the ship flies in, < 1 for layers further away. Any layer lines up
 * with the ship row when the camera is at that altitude.
 */
export function screenY(alt: number, cam: number, f = 1): number {
  return SHIP_Y - (alt - cam) * f;
}

/** Screen row back to world altitude for layer `f`. */
export function altAt(y: number, cam: number, f = 1): number {
  return cam + (SHIP_Y - y) / f;
}
