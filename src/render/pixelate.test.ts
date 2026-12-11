import { describe, expect, it } from 'vitest';
import type { RGB } from './color';
import { nearest, pixelateRGBA } from './pixelate';

const PAL: RGB[] = [[0, 0, 0], [255, 255, 255], [200, 0, 0]];

describe('nearest', () => {
  it('picks the closest palette color', () => {
    expect(nearest([10, 10, 10], PAL)).toEqual([0, 0, 0]);
    expect(nearest([240, 250, 245], PAL)).toEqual([255, 255, 255]);
    expect(nearest([180, 20, 10], PAL)).toEqual([200, 0, 0]);
  });
});

describe('pixelateRGBA', () => {
  it('downscales, quantizes and outlines a solid block', () => {
    // 4x4 opaque near-white image -> 2x2, plus a 1 px outline ring = 4x4
    const src = new Uint8ClampedArray(4 * 4 * 4);
    for (let i = 0; i < 16; i++) src.set([250, 250, 250, 255], i * 4);
    const { data, width, height } = pixelateRGBA(src, 4, 4, 2, 2, PAL);
    expect([width, height]).toEqual([4, 4]);
    const at = (x: number, y: number) => Array.from(data.slice((y * 4 + x) * 4, (y * 4 + x) * 4 + 4));
    expect(at(1, 1)).toEqual([255, 255, 255, 255]); // body
    expect(at(0, 1)).toEqual([0, 0, 0, 255]);       // outline
    expect(at(0, 0)).toEqual([0, 0, 0, 0]);         // diagonal corner stays empty
  });

  it('drops mostly transparent pixels', () => {
    const src = new Uint8ClampedArray(2 * 2 * 4); // all transparent
    const { data } = pixelateRGBA(src, 2, 2, 1, 1, PAL);
    expect(Array.from(data).every((v) => v === 0)).toBe(true);
  });
});
