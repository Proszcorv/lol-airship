import { PX_PER_M, SHIP_X, SHIP_Y } from './world';

/** Pixel-snapped rectangle fill. */
export function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/**
 * Camera: `x` is the distance flown (pixels in the ship's layer), `alt` the
 * altitude in meters. Layers further away use a parallax factor `f` < 1 on
 * both axes; every layer lines up with the ship when it is at the camera.
 */
export interface Cam {
  x: number;
  alt: number;
}

/**
 * The camera's vertical offset for layer `f`, snapped to whole pixels once
 * per layer. Every piece of a layer then steps on the same frame; rounding
 * each piece on its own made slow climbs and sinks shimmer.
 */
const camRow = (cam: Cam, f: number): number => Math.round(cam.alt * PX_PER_M * f);

/** World altitude (m) to screen row for layer `f`. */
export function screenY(alt: number, cam: Cam, f = 1): number {
  return SHIP_Y - alt * PX_PER_M * f + camRow(cam, f);
}

/** World x (layer pixels) to screen column for layer `f`. */
export function screenX(x: number, cam: Cam, f = 1): number {
  return SHIP_X + (x - cam.x) * f;
}

/** Screen row back to world altitude for layer `f`. */
export function altAt(y: number, cam: Cam, f = 1): number {
  return (SHIP_Y - y + camRow(cam, f)) / (PX_PER_M * f);
}

/** Screen column back to world x for layer `f`. */
export function worldX(x: number, cam: Cam, f = 1): number {
  return cam.x + (x - SHIP_X) / f;
}

/** Positive modulo, for things that wrap around the screen. */
export function wrap(v: number, m: number): number {
  return ((v % m) + m) % m;
}
