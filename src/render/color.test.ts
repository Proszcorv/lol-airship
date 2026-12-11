import { describe, expect, it } from 'vitest';
import { colorAt, valueAt, type ColorStop } from './color';

const stops: ColorStop[] = [
  [0, [0, 0, 0]],
  [100, [100, 200, 50]],
  [300, [100, 0, 50]],
];

describe('colorAt', () => {
  it('clamps below the first and above the last stop', () => {
    expect(colorAt(stops, -50)).toEqual([0, 0, 0]);
    expect(colorAt(stops, 9999)).toEqual([100, 0, 50]);
  });

  it('interpolates between neighbouring stops', () => {
    expect(colorAt(stops, 50)).toEqual([50, 100, 25]);
    expect(colorAt(stops, 200)).toEqual([100, 100, 50]);
  });

  it('hits stops exactly', () => {
    expect(colorAt(stops, 100)).toEqual([100, 200, 50]);
  });
});

describe('valueAt', () => {
  it('interpolates and clamps', () => {
    const curve = [[0, 1], [10, 0]] as const;
    expect(valueAt(curve, -1)).toBe(1);
    expect(valueAt(curve, 5)).toBe(0.5);
    expect(valueAt(curve, 20)).toBe(0);
  });
});
