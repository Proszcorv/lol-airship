import { evaluate, hasPerfect, makeGuessRound, makeNameRound, type Answer, type Outcome, type Round } from '../puzzles/rounds';
import { canName, CLOSEST_TEMPLATES } from '../puzzles/templates';
import { climbFor, nextCombo } from './scoring';
import type { Band } from './types';

export const DAILY_ROUNDS = 7;
/** Where an endless run starts: in Zaun, with some room above the sludge. */
export const ENDLESS_START = 400;

/**
 * Streams rounds from one seeded generator, so the same seed always gives the
 * same sequence. Name and guess rounds alternate (name first); a template is
 * never used twice in a row, and the same subject is never asked twice.
 */
export class RoundSource {
  private readonly rounds: Round[] = [];
  private readonly asked = new Set<string>();
  private readonly recent: string[] = [];

  constructor(private readonly rng: () => number) {}

  get(i: number): Round {
    while (this.rounds.length <= i) this.rounds.push(this.make(this.rounds.length));
    return this.rounds[i];
  }

  private make(i: number): Round {
    for (;;) {
      const naming = i % 2 === 0;
      const options = CLOSEST_TEMPLATES.filter((t) => !this.recent.includes(t.id) && (!naming || canName(t)));
      const t = options[Math.floor(this.rng() * options.length)];
      const round = naming && canName(t) ? makeNameRound(t, this.rng) : makeGuessRound(t, this.rng, this.asked);
      if (!hasPerfect(round)) continue;
      if (round.kind === 'guess') this.asked.add(round.subject.id);
      this.recent.push(t.id);
      if (this.recent.length > 2) this.recent.shift();
      return round;
    }
  }
}

export interface GameOptions {
  /** Number of rounds; Infinity for endless (ends when the ship hits the sludge). */
  total: number;
  startAltitude?: number;
}

/**
 * Endless sinking speed (m/s): it starts once the first answer is in and
 * grows with every answer, so the pace keeps rising.
 */
export const SINK = { start: 14, perAnswer: 0.8, max: 45 };

export function sinkRate(answers: number): number {
  return Math.min(SINK.max, SINK.start + SINK.perAnswer * answers);
}

/** An outcome with what it earned: meters (combo included) and the combo after it. */
export interface Scored extends Outcome {
  climb: number;
  combo: number;
}

/** One playthrough: the rounds, the answers so far and the altitude they earned. */
export class Game {
  readonly total: number;
  index = 0;
  altitude: number;
  /** Highest altitude reached so far. */
  peak: number;
  readonly bands: Band[] = [];
  readonly answers: Answer[] = [];
  /** Perfect/good answers in a row (see scoring.ts). */
  combo = 0;
  private answered = false;
  private readonly source: RoundSource;

  constructor(rng: () => number, opts: GameOptions) {
    this.source = new RoundSource(rng);
    this.total = opts.total;
    this.altitude = opts.startAltitude ?? 0;
    this.peak = this.altitude;
  }

  get endless(): boolean {
    return !Number.isFinite(this.total);
  }

  get current(): Round {
    return this.source.get(this.index);
  }

  get isAnswered(): boolean {
    return this.answered;
  }

  /** Daily: all rounds answered. Endless: the ship fell back into the sewer. */
  get done(): boolean {
    if (!this.answered) return false;
    return this.endless ? this.altitude <= 0 : this.index === this.total - 1;
  }

  answer(a: Answer): Scored {
    if (this.answered) throw new Error('round already answered');
    const out = evaluate(this.current, a);
    this.answered = true;
    this.answers.push(a);
    this.bands.push(out.band);
    this.combo = nextCombo(this.combo, out.band);
    const climb = climbFor(out.band, this.combo);
    this.altitude = Math.max(0, this.altitude + climb);
    this.peak = Math.max(this.peak, this.altitude);
    return { ...out, climb, combo: this.combo };
  }

  /** Endless: the ship loses height over time. Returns true once it hits the bottom. */
  drain(meters: number): boolean {
    this.altitude = Math.max(0, this.altitude - meters);
    return this.altitude <= 0;
  }

  next(): void {
    if (!this.answered || this.done) return;
    this.index++;
    this.answered = false;
  }
}
