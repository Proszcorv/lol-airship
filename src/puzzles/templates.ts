import { champions, items, type Champion, type Item } from '../data';

const num = new Intl.NumberFormat('en-US');

interface TemplateBase {
  id: string;
  /** Short title shown above the question. */
  title: string;
  /** The 'name' question (game text is English). */
  question: string;
  /** The 'guess' question about one champion/item. */
  ask: (name: string) => string;
  /** Unit shown next to the number input ('' for none). */
  unit: string;
  /** Deviation that counts as one "scale unit" for banding (see scoring.ts). */
  scale: number;
  format: (v: number) => string;
}

export type ClosestTemplate =
  | (TemplateBase & {
    pool: 'champion';
    value: (c: Champion) => number | null;
    /** Champions whose value may be picked as a target. */
    targetable?: (c: Champion) => boolean;
  })
  | (TemplateBase & {
    pool: 'item';
    value: (i: Item) => number | null;
    targetable?: (i: Item) => boolean;
  });

const gold = (v: number) => `${num.format(v)} gold`;

export const CLOSEST_TEMPLATES: readonly ClosestTemplate[] = [
  {
    id: 'item-gold',
    pool: 'item',
    title: 'Item cost',
    question: 'Which item costs closest to this?',
    ask: (n) => `How much does ${n} cost?`,
    unit: 'gold',
    scale: 200,
    value: (i) => i.gold,
    targetable: (i) => !i.consumable && i.gold >= 300,
    format: gold,
  },
  {
    id: 'champ-range',
    pool: 'champion',
    title: 'Attack range',
    question: 'Which champion\'s attack range is closest to this?',
    ask: (n) => `What is ${n}'s attack range?`,
    unit: '',
    scale: 50,
    value: (c) => c.stats.attackRange,
    format: (v) => num.format(v),
  },
  {
    id: 'champ-ms',
    pool: 'champion',
    title: 'Move speed',
    question: 'Which champion\'s base move speed is closest to this?',
    ask: (n) => `What is ${n}'s base move speed?`,
    unit: '',
    scale: 10,
    value: (c) => c.stats.moveSpeed,
    format: (v) => num.format(v),
  },
  {
    id: 'champ-hp',
    pool: 'champion',
    title: 'Base HP',
    question: 'Which champion\'s level 1 HP is closest to this?',
    ask: (n) => `How much HP does ${n} have at level 1?`,
    unit: 'HP',
    scale: 40,
    value: (c) => c.stats.hp,
    format: (v) => `${num.format(v)} HP`,
  },
  {
    id: 'champ-year',
    pool: 'champion',
    title: 'Release year',
    question: 'Which champion was released in this year (or closest to it)?',
    ask: (n) => `In which year was ${n} released?`,
    unit: '',
    scale: 2,
    value: (c) => (c.releaseDate ? Number(c.releaseDate.slice(0, 4)) : null),
    format: (v) => String(v),
  },
  {
    id: 'champ-skins',
    pool: 'champion',
    title: 'Skins',
    question: 'Which champion has closest to this many skins (chromas not counted)?',
    ask: (n) => `How many skins does ${n} have (chromas not counted)?`,
    unit: 'skins',
    scale: 4,
    value: (c) => c.skins,
    format: (v) => `${v} skin${v === 1 ? '' : 's'}`,
  },
];

export interface Valued {
  id: string;
  name: string;
  value: number;
}

/** Every entity of the template's pool that has a value, with that value. */
export function valuesOf(t: ClosestTemplate, onlyTargetable = false): Valued[] {
  const out: Valued[] = [];
  if (t.pool === 'champion') {
    for (const c of champions) {
      const v = t.value(c);
      if (v !== null && (!onlyTargetable || (t.targetable?.(c) ?? true))) out.push({ id: c.id, name: c.name, value: v });
    }
  } else {
    for (const i of items) {
      const v = t.value(i);
      if (v !== null && (!onlyTargetable || (t.targetable?.(i) ?? true))) out.push({ id: i.id, name: i.name, value: v });
    }
  }
  return out;
}
