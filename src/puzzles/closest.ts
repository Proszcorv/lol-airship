import { bandFor } from '../game/scoring';
import type { Band } from '../game/types';
import { valuesOf, type ClosestTemplate } from './templates';

export interface ClosestRound {
  kind: 'closest';
  template: ClosestTemplate;
  target: number;
}

export interface ClosestOutcome {
  name: string;
  value: number;
  deviation: number;
  band: Band;
  /** The best possible answers (up to 3 names) and how many there are. */
  best: { names: string[]; count: number; value: number };
}

/**
 * Pick a target from the values that really occur, so a perfect answer
 * always exists; distinct values are equally likely, however many share one.
 */
export function makeClosestRound(template: ClosestTemplate, rng: () => number): ClosestRound {
  const values = [...new Set(valuesOf(template, true).map((v) => v.value))].sort((a, b) => a - b);
  if (!values.length) throw new Error(`template ${template.id} has no targets`);
  return { kind: 'closest', template, target: values[Math.floor(rng() * values.length)] };
}

/** True when some answer reaches the perfect band (the template's sanity check). */
export function hasPerfect(round: ClosestRound): boolean {
  return valuesOf(round.template).some(
    (v) => bandFor('closest', v.value - round.target, round.template.scale) === 'perfect',
  );
}

export function evaluateClosest(round: ClosestRound, id: string): ClosestOutcome {
  const all = valuesOf(round.template);
  const pick = all.find((v) => v.id === id);
  if (!pick) throw new Error(`unknown answer ${id}`);
  const deviation = pick.value - round.target;

  const bestDev = Math.min(...all.map((v) => Math.abs(v.value - round.target)));
  const bestAll = all.filter((v) => Math.abs(v.value - round.target) === bestDev);
  // prefer showing the player's own pick if it is among the best
  bestAll.sort((a, b) => Number(b.id === id) - Number(a.id === id) || a.name.localeCompare(b.name, 'en'));

  return {
    name: pick.name,
    value: pick.value,
    deviation,
    band: bandFor('closest', deviation, round.template.scale),
    best: { names: bestAll.slice(0, 3).map((v) => v.name), count: bestAll.length, value: bestAll[0].value },
  };
}
