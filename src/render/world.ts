import type { ColorStop, RGB } from './color';

/**
 * Logical canvas resolution. The height is fixed; the width follows the
 * window's aspect ratio (16:9 gives 320) so the stage fills the screen.
 */
export const H = 180;
export const MIN_W = 320;
export const MAX_W = 480;
export let W = MIN_W;

/** Screen position of the ship's center; the camera follows this point. */
export let SHIP_X = 120;

/** Set the logical width (clamped); call before drawing the next frame. */
export function setViewWidth(w: number): void {
  W = Math.round(Math.max(MIN_W, Math.min(MAX_W, w)));
  // the ship keeps 3/8 of the way across; the card has the rest
  SHIP_X = Math.round(W * 0.375);
}
export const SHIP_Y = 100;

/** Screen pixels per meter of altitude in the ship's own layer. */
export const PX_PER_M = 0.6;

/** Forward speed of the ship's own layer, in pixels per second. */
export const FORWARD_SPEED = 22;

/**
 * The vertical city, bottom to top (meters). The ship climbs out of the
 * sewer, through Zaun, past the border slab where the smog stops, up
 * through Piltover, into clouds and finally the stars, while it keeps
 * flying forward.
 */
export const ZONE = {
  sludge: -75,      // toxic water surface at the bottom of the sewer
  sewerTop: 300,    // the sewer vault ends; Zaun stands on top of it
  bridge: 1000,     // the border slab: Zaun's ceiling, Piltover's ground
  piltoverTop: 1760,// the highest spires
  cloudLow: 1550,
  cloudHigh: 2150,
  starsFrom: 1850,
} as const;

/** Backdrop color far behind everything, keyed by altitude. */
export const BACKDROP: ColorStop[] = [
  [-100, [8, 10, 12]],
  [150, [14, 12, 22]],
  [300, [24, 38, 32]],
  [420, [40, 66, 52]],
  [750, [66, 102, 76]],
  [960, [112, 130, 100]],
  [1060, [186, 176, 146]],
  [1300, [214, 200, 166]],
  [1550, [132, 172, 206]],
  [1900, [62, 98, 172]],
  [2200, [24, 30, 76]],
  [2500, [10, 12, 36]],
];

/** Haze laid over the far layer: green smog below the bridge, warm air above. */
export const HAZE: ColorStop[] = [
  [0, [24, 36, 30]],
  [900, [60, 110, 75]],
  [1040, [210, 196, 160]],
  [1600, [220, 220, 230]],
];

export const HAZE_ALPHA: (readonly [number, number])[] = [
  [0, 0.15],
  [300, 0.2],
  [950, 0.35],
  [1060, 0.18],
  [1700, 0.05],
];

/** Strength of the green smog band in front of the city (0..1). */
export const SMOG: (readonly [number, number])[] = [
  [-100, 0.25],
  [300, 0.6],
  [940, 0.9],
  [1010, 0],
];

export const PAL = {
  sewerBrick: [34, 28, 44] as RGB,
  sewerBrickHi: [52, 44, 66] as RGB,
  sewerMortar: [20, 16, 28] as RGB,
  pipe: [46, 66, 58] as RGB,
  pipeHi: [78, 110, 92] as RGB,
  sludge: [70, 220, 120] as RGB,
  sludgeDeep: [22, 90, 60] as RGB,

  zaunBody: [20, 34, 30] as RGB,
  zaunBodyHi: [38, 60, 50] as RGB,
  zaunWindow: [125, 255, 168] as RGB,
  zaunFire: [255, 160, 70] as RGB,
  zaunFar: [18, 32, 28] as RGB,
  zaunFarEdge: [36, 60, 50] as RGB,
  glass: [80, 160, 120] as RGB,

  bridgeStone: [92, 80, 66] as RGB,
  bridgeLit: [196, 168, 112] as RGB,
  bridgeLamp: [255, 220, 140] as RGB,

  pilStone: [206, 188, 150] as RGB,
  pilShade: [164, 144, 112] as RGB,
  pilTrim: [214, 166, 74] as RGB,
  pilWindow: [255, 220, 120] as RGB,
  pilRoof: [168, 74, 52] as RGB,
  pilDome: [92, 150, 128] as RGB,
  pilFar: [190, 176, 146] as RGB,
  pilFarEdge: [240, 228, 200] as RGB,
} as const;
