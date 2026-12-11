import type { RGB } from './color';

/**
 * Palette the airship is quantized to: warm woods, brass and weathered
 * canvas, so it sits in the same pixel-art world as the city.
 */
export const SHIP_PALETTE: readonly RGB[] = [
  [24, 18, 16],    // outline / deepest shadow
  [52, 38, 30],    // dark wood
  [84, 60, 42],    // wood
  [124, 90, 60],   // light wood
  [160, 124, 84],  // rope / worn wood
  [184, 138, 64],  // brass
  [226, 186, 104], // brass highlight
  [70, 68, 66],    // iron
  [112, 108, 102], // grey
  [150, 144, 134], // canvas shadow
  [190, 182, 166], // canvas mid
  [222, 214, 196], // canvas light
  [244, 238, 222], // canvas highlight
];

export const OUTLINE: RGB = SHIP_PALETTE[0];

/** Nearest palette color by weighted RGB distance (rough perceptual weights). */
export function nearest(c: RGB, palette: readonly RGB[] = SHIP_PALETTE): RGB {
  let best = palette[0];
  let bestD = Infinity;
  for (const p of palette) {
    const dr = c[0] - p[0];
    const dg = c[1] - p[1];
    const db = c[2] - p[2];
    const d = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

/**
 * Box-filter RGBA pixels down to `tw` x `th`, quantize every opaque pixel to
 * the palette, and add a 1 px dark outline around the silhouette. The result
 * is (tw + 2) x (th + 2) to leave room for the outline.
 */
export function pixelateRGBA(
  src: Uint8ClampedArray, sw: number, sh: number, tw: number, th: number,
  palette: readonly RGB[] = SHIP_PALETTE,
): { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number } {
  const ow = tw + 2;
  const oh = th + 2;
  const out = new Uint8ClampedArray(ow * oh * 4);
  const solid = new Uint8Array(ow * oh);
  const fx = sw / tw;
  const fy = sh / th;

  for (let ty = 0; ty < th; ty++) {
    for (let tx = 0; tx < tw; tx++) {
      const x0 = Math.floor(tx * fx);
      const x1 = Math.max(x0 + 1, Math.floor((tx + 1) * fx));
      const y0 = Math.floor(ty * fy);
      const y1 = Math.max(y0 + 1, Math.floor((ty + 1) * fy));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * sw + x) * 4;
          const al = src[i + 3];
          r += src[i] * al;
          g += src[i + 1] * al;
          b += src[i + 2] * al;
          a += al;
          n++;
        }
      }
      if (a / n < 110) continue; // mostly transparent: leave empty
      const q = nearest([r / a, g / a, b / a], palette);
      const o = ((ty + 1) * ow + tx + 1);
      solid[o] = 1;
      out.set([q[0], q[1], q[2], 255], o * 4);
    }
  }

  // outline: empty pixels touching the silhouette (4-neighbourhood)
  const outline = palette[0];
  for (let y = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      const o = y * ow + x;
      if (solid[o]) continue;
      const touch = (x > 0 && solid[o - 1]) || (x < ow - 1 && solid[o + 1])
        || (y > 0 && solid[o - ow]) || (y < oh - 1 && solid[o + ow]);
      if (touch) out.set([outline[0], outline[1], outline[2], 255], o * 4);
    }
  }
  return { data: out, width: ow, height: oh };
}

/** Browser helper: pixelate a loaded image into a canvas `targetW` wide (plus outline). */
export function pixelateImage(img: HTMLImageElement, targetW: number): HTMLCanvasElement {
  const sw = img.naturalWidth;
  const sh = img.naturalHeight;
  const th = Math.round((sh * targetW) / sw);
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = sw;
  srcCanvas.height = sh;
  const sctx = srcCanvas.getContext('2d')!;
  sctx.drawImage(img, 0, 0);
  const { data, width, height } = pixelateRGBA(sctx.getImageData(0, 0, sw, sh).data, sw, sh, targetW, th);
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  out.getContext('2d')!.putImageData(new ImageData(data, width, height), 0, 0);
  return out;
}
