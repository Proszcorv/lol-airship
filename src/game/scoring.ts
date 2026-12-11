import type { Band } from './types';

/** Meters climbed per answer band (values from the prototype; to be tuned). */
export const CLIMB: Record<Band, number> = {
  perfect: 320,
  good: 190,
  ok: 90,
  bad: -60,
};
