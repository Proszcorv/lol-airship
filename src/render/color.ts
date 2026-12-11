export type RGB = readonly [number, number, number];

/** A color keyed to an altitude in meters. Stops must be sorted by altitude. */
export type ColorStop = readonly [altitude: number, color: RGB];

export function lerp(a: number, b: number, k: number): number {
  return a + (b - a) * k;
}

export function clamp01(k: number): number {
  return k < 0 ? 0 : k > 1 ? 1 : k;
}

export function lerpRGB(a: RGB, b: RGB, k: number): RGB {
  return [
    Math.round(lerp(a[0], b[0], k)),
    Math.round(lerp(a[1], b[1], k)),
    Math.round(lerp(a[2], b[2], k)),
  ];
}

/** Linear interpolation along a list of altitude stops, clamped at both ends. */
export function colorAt(stops: readonly ColorStop[], altitude: number): RGB {
  if (stops.length === 0) throw new Error('colorAt: empty stops');
  if (altitude <= stops[0][0]) return stops[0][1];
  for (let i = 0; i < stops.length - 1; i++) {
    const [a, ca] = stops[i];
    const [b, cb] = stops[i + 1];
    if (altitude <= b) return lerpRGB(ca, cb, (altitude - a) / (b - a));
  }
  return stops[stops.length - 1][1];
}

/** Piecewise-linear scalar curve over altitude, same rules as colorAt. */
export function valueAt(stops: readonly (readonly [number, number])[], altitude: number): number {
  if (altitude <= stops[0][0]) return stops[0][1];
  for (let i = 0; i < stops.length - 1; i++) {
    const [a, va] = stops[i];
    const [b, vb] = stops[i + 1];
    if (altitude <= b) return lerp(va, vb, (altitude - a) / (b - a));
  }
  return stops[stops.length - 1][1];
}

export function css(c: RGB, alpha = 1): string {
  return alpha >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${alpha.toFixed(3)})`;
}
