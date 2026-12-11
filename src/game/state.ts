import { evaluate, hasPerfect, makeGuessRound, makeNameRound, type Answer, type Outcome, type Round } from '../puzzles/rounds';
import { canName, CLOSEST_TEMPLATES, type ClosestTemplate } from '../puzzles/templates';
import { climbFor, nextCombo } from './scoring';
import type { Band } from './types';

export const DAILY_ROUNDS = 7;
/** Where an endless run starts: in Zaun, with some room above the sludge. */
export const ENDLESS_START = 400;

/**
 * Streams rounds from one seeded generator, so the same seed always gives the
 * same sequence. Name and guess rounds alternate (name first); a template is
 * never used twice in a row, the same subject is never asked twice, and the
 * rounds of one block (a daily) all come from different categories.
 */
/** Within each block of this many rounds (a whole daily), no category repeats. */
export const CATEGORY_BLOCK = 7;

export class RoundSource {
  private readonly rounds: Round[] = [];
  private readonly asked = new Set<string>();
  private readonly recent: string[] = [];
  /** Categories already used in the current block of CATEGORY_BLOCK rounds. */
  private readonly usedCategories = new Set<string>();

  constructor(private readonly rng: () => number) {}

  get(i: number): Round {
    while (this.rounds.length <= i) this.rounds.push(this.make(this.rounds.length));
    return this.rounds[i];
  }

  private pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.rng() * list.length)];
  }

  private make(i: number): Round {
    if (i % CATEGORY_BLOCK === 0) this.usedCategories.clear();
    const naming = i % 2 === 0;
    const eligible = (t: ClosestTemplate) => !this.recent.includes(t.id) && (!naming || canName(t));
    const nameable = new Set(CLOSEST_TEMPLATES.filter(canName).map((t) => t.category));
    // name rounds still to come in this block, and categories left for them
    const blockEnd = i - (i % CATEGORY_BLOCK) + CATEGORY_BLOCK;
    let namesLeft = 0;
    for (let j = i + 1; j < blockEnd; j++) if (j % 2 === 0) namesLeft++;
    const freeNameable = [...nameable].filter((c) => !this.usedCategories.has(c)).length;

    for (;;) {
      let cats = [...new Set(CLOSEST_TEMPLATES.filter(eligible).map((t) => t.category))]
        .filter((c) => !this.usedCategories.has(c));
      // a guess round leaves enough nameable categories for the name rounds ahead
      if (!naming && freeNameable <= namesLeft) {
        const others = cats.filter((c) => !nameable.has(c));
        if (others.length) cats = others;
      }
      if (!cats.length) cats = [...new Set(CLOSEST_TEMPLATES.filter(eligible).map((t) => t.category))];
      const category = this.pick(cats);
      const t = this.pick(CLOSEST_TEMPLATES.filter((x) => eligible(x) && x.category === category));
      const round = naming && canName(t) ? makeNameRound(t, this.rng) : makeGuessRound(t, this.rng, this.asked);
      if (!hasPerfect(round)) continue;
      if (round.kind === 'guess') this.asked.add(round.subject.id);
      this.usedCategories.add(category);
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
