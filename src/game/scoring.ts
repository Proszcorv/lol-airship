import type { Band, RoundKind } from './types';

/** Meters climbed per answer band (values from the prototype; to be tuned). */
export const CLIMB: Record<Band, number> = {
  perfect: 320,
  good: 190,
  ok: 90,
  bad: -60,
};

/**
 * Band limits per round kind, as a deviation relative to the round's scale
 * (|answer - target| / scale). At or below the limit earns the band; anything
 * above `ok` is `bad`. All band tuning lives here.
 */
export const BAND_LIMITS: Record<RoundKind, Record<Exclude<Band, 'bad'>, number>> = {
  closest: { perfect: 0.05, good: 0.5, ok: 1.5 },
  exact: { perfect: 0, good: 0.03, ok: 0.1 },
};

export function bandFor(kind: RoundKind, deviation: number, scale: number): Band {
  const rel = Math.abs(deviation) / scale;
  const lim = BAND_LIMITS[kind];
  const eps = 1e-9;
  if (rel <= lim.perfect + eps) return 'perfect';
  if (rel <= lim.good + eps) return 'good';
  if (rel <= lim.ok + eps) return 'ok';
  return 'bad';
}
