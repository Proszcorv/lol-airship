import type { Band, RoundKind } from './types';

/** Meters climbed per answer band (starting values; to be tuned). */
export const CLIMB: Record<Band, number> = {
  perfect: 320,
  good: 190,
  ok: 90,
  bad: -60,
  miss: -150,
};

/** Bands from best to worst. */
export const BANDS: readonly Band[] = ['perfect', 'good', 'ok', 'bad', 'miss'];

/**
 * Band limits per round kind, as a deviation relative to the round's scale
 * (|answer - target| / scale). At or below a limit earns that band; anything
 * above `bad` is `miss`. All band tuning lives here.
 */
export const BAND_LIMITS: Record<RoundKind, Record<Exclude<Band, 'miss'>, number>> = {
  name: { perfect: 0.05, good: 0.5, ok: 1.5, bad: 4 },
  guess: { perfect: 0.25, good: 0.75, ok: 2, bad: 5 },
  exact: { perfect: 0, good: 0.03, ok: 0.1, bad: 0.3 },
};

export function bandFor(kind: RoundKind, deviation: number, scale: number): Band {
  const rel = Math.abs(deviation) / scale;
  const lim = BAND_LIMITS[kind];
  const eps = 1e-9;
  if (rel <= lim.perfect + eps) return 'perfect';
  if (rel <= lim.good + eps) return 'good';
  if (rel <= lim.ok + eps) return 'ok';
  if (rel <= lim.bad + eps) return 'bad';
  return 'miss';
}
