import { bandFor } from '../game/scoring';
import type { Band } from '../game/types';
import { scaleOf, valuesOf, type ClosestTemplate, type NameableTemplate, type Valued } from './templates';

/** Name a champion/item whose value is nearest `target`. */
export interface NameRound {
  kind: 'name';
  template: NameableTemplate;
  target: number;
}

/** Type the value of `subject`. */
export interface GuessRound {
  kind: 'guess';
  template: ClosestTemplate;
  subject: Valued;
}

export type Round = NameRound | GuessRound;

/** A chosen champion/item id, a typed number, or null when time ran out. */
export type Answer = { id: string } | { value: number } | null;

export interface Outcome {
  band: Band;
  /** What the player gave: a name with its value, a bare number, or null on timeout. */
  mine: { name?: string; value: number } | null;
  /** The right answer(s): up to 3 names (none for guess rounds) and the value. */
  best: { names: string[]; count: number; value: number };
}

/** Time allowed per round kind, in seconds. */
export const TIME_LIMIT: Record<Round['kind'], number> = { name: 15, guess: 10 };
/** Endless is faster: less time to think, and running out sinks you like a miss. */
export const ENDLESS_TIME_LIMIT: Record<Round['kind'], number> = { name: 10, guess: 7 };

/**
 * Pick a target from the values that really occur, so a perfect answer
 * always exists; distinct values are equally likely, however many share one.
 */
export function makeNameRound(template: NameableTemplate, rng: () => number): NameRound {
  const values = [...new Set(valuesOf(template, true).map((v) => v.value))].sort((a, b) => a - b);
  if (!values.length) throw new Error(`template ${template.id} has no targets`);
  return { kind: 'name', template, target: values[Math.floor(rng() * values.length)] };
}

/** Pick a subject, skipping ids already asked about today. */
export function makeGuessRound(template: ClosestTemplate, rng: () => number, avoid: ReadonlySet<string> = new Set()): GuessRound {
  const pool = valuesOf(template, true).filter((v) => !avoid.has(v.id));
  if (!pool.length) throw new Error(`template ${template.id} has no subjects`);
  return { kind: 'guess', template, subject: pool[Math.floor(rng() * pool.length)] };
}

/** True when some answer reaches the perfect band (the template's sanity check). */
export function hasPerfect(round: Round): boolean {
  if (round.kind === 'guess') return true;
  return valuesOf(round.template).some(
    (v) => bandFor('name', v.value - round.target, scaleOf(round.template, round.target)) === 'perfect',
  );
}

export function evaluate(round: Round, answer: Answer): Outcome {
  return round.kind === 'name' ? evaluateName(round, answer) : evaluateGuess(round, answer);
}

function evaluateName(round: NameRound, answer: Answer): Outcome {
  const all = valuesOf(round.template);
  const id = answer && 'id' in answer ? answer.id : null;
  const pick = id === null ? null : all.find((v) => v.id === id);
  if (id !== null && !pick) throw new Error(`unknown answer ${id}`);

  const bestDev = Math.min(...all.map((v) => Math.abs(v.value - round.target)));
  const bestAll = all.filter((v) => Math.abs(v.value - round.target) === bestDev);
  // prefer showing the player's own pick if it is among the best
  bestAll.sort((a, b) => Number(b.id === id) - Number(a.id === id) || a.name.localeCompare(b.name, 'en'));
  const best = { names: bestAll.slice(0, 3).map((v) => v.name), count: bestAll.length, value: bestAll[0].value };

  if (!pick) return { band: 'miss', mine: null, best };
  return {
    band: bandFor('name', pick.value - round.target, scaleOf(round.template, round.target)),
    mine: { name: pick.name, value: pick.value },
    best,
  };
}

function evaluateGuess(round: GuessRound, answer: Answer): Outcome {
  const best = { names: [], count: 1, value: round.subject.value };
  const value = answer && 'value' in answer ? answer.value : null;
  if (value === null || !Number.isFinite(value)) return { band: 'miss', mine: null, best };
  return {
    band: bandFor('guess', value - round.subject.value, scaleOf(round.template, round.subject.value)),
    mine: { value },
    best,
  };
}
