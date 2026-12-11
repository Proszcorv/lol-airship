import type { ColorStop, RGB } from './color';

/** Logical canvas resolution (9:16). */
export const W = 180;
export const H = 320;

/** Screen row the ship (and the camera altitude) sits on. */
export const SHIP_Y = Math.round(H * 0.56);

/**
 * The vertical city, bottom to top (meters). The ship climbs from the sewer,
 * through Zaun, past the bridge where the smog stops, up through Piltover,
 * into clouds and finally the stars.
 */
export const ZONE = {
  sludge: -58,      // toxic water surface at the bottom of the shaft
  sewerTop: 300,    // the shaft opens into Zaun
  bridge: 1000,     // the bridge deck: the border between the two cities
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
