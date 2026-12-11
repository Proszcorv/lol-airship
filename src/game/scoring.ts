import type { Band, RoundKind } from './types';

/** Base meters climbed per answer band, before the combo bonus. */
export const CLIMB: Record<Band, number> = {
  perfect: 600,
  great: 360,
  good: 220,
  ok: 120,
  bad: -40,
  miss: -110,
};

/** Bands from best to worst. */
export const BANDS: readonly Band[] = ['perfect', 'great', 'good', 'ok', 'bad', 'miss'];

/**
 * Band limits per round kind, as a deviation relative to the round's scale
 * (|answer - target| / scale). At or below a limit earns that band; anything
 * above `bad` is `miss`. All band tuning lives here.
 */
export const BAND_LIMITS: Record<RoundKind, Record<Exclude<Band, 'perfect' | 'miss'>, number>> = {
  name: { great: 0.1, good: 1, ok: 2.5, bad: 5 },
  guess: { great: 0.35, good: 1.25, ok: 3, bad: 6 },
  exact: { great: 0.01, good: 0.03, ok: 0.1, bad: 0.3 },
};

export function bandFor(kind: RoundKind, deviation: number, scale: number): Band {
  const rel = Math.abs(deviation) / scale;
  const lim = BAND_LIMITS[kind];
  const eps = 1e-9;
  if (Math.abs(deviation) < eps) return 'perfect';
  if (rel <= lim.great + eps) return 'great';
  if (rel <= lim.good + eps) return 'good';
  if (rel <= lim.ok + eps) return 'ok';
  if (rel <= lim.bad + eps) return 'bad';
  return 'miss';
}

/** Perfect, great and good answers in a row build a combo; anything worse breaks it. */
export const COMBO_STEP = 0.25;
export const COMBO_MAX = 2;

export function nextCombo(combo: number, band: Band): number {
  return band === 'perfect' || band === 'great' || band === 'good' ? combo + 1 : 0;
}

/** Climb multiplier for the n-th answer in a combo (1st: ×1, 2nd: ×1.25 … up to ×2). */
export function comboMultiplier(combo: number): number {
  return Math.min(COMBO_MAX, 1 + COMBO_STEP * Math.max(0, combo - 1));
}

/** Meters gained for a band at a given combo; only climbs are multiplied. */
export function climbFor(band: Band, combo: number): number {
  const base = CLIMB[band];
  return base > 0 ? Math.round(base * comboMultiplier(combo)) : base;
}
