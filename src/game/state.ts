import { evaluateClosest, hasPerfect, makeClosestRound, type ClosestOutcome, type ClosestRound } from '../puzzles/closest';
import { CLOSEST_TEMPLATES } from '../puzzles/templates';
import { CLIMB } from './scoring';
import type { Band } from './types';

export const ROUNDS = 7;

/** Build the round list: no template twice in a row, none more than twice. */
export function makeRounds(rng: () => number, count = ROUNDS): ClosestRound[] {
  const used = new Map<string, number>();
  const rounds: ClosestRound[] = [];
  let prev = '';
  while (rounds.length < count) {
    const options = CLOSEST_TEMPLATES.filter((t) => t.id !== prev && (used.get(t.id) ?? 0) < 2);
    const t = options[Math.floor(rng() * options.length)];
    const round = makeClosestRound(t, rng);
    if (!hasPerfect(round)) continue;
    rounds.push(round);
    used.set(t.id, (used.get(t.id) ?? 0) + 1);
    prev = t.id;
  }
  return rounds;
}

/** One playthrough: the rounds, the answers so far and the altitude they earned. */
export class Game {
  readonly rounds: ClosestRound[];
  index = 0;
  altitude = 0;
  readonly bands: Band[] = [];
  private answered = false;

  constructor(rng: () => number) {
    this.rounds = makeRounds(rng);
  }

  get current(): ClosestRound {
    return this.rounds[this.index];
  }

  get isAnswered(): boolean {
    return this.answered;
  }

  get done(): boolean {
    return this.answered && this.index === this.rounds.length - 1;
  }

  answer(id: string): ClosestOutcome {
    if (this.answered) throw new Error('round already answered');
    const out = evaluateClosest(this.current, id);
    this.answered = true;
    this.bands.push(out.band);
    this.altitude = Math.max(0, this.altitude + CLIMB[out.band]);
    return out;
  }

  next(): void {
    if (!this.answered || this.done) return;
    this.index++;
    this.answered = false;
  }
}
