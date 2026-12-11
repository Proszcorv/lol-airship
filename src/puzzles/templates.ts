import { champions, items, type Champion, type Item } from '../data';

const num = new Intl.NumberFormat('hu-HU');

interface TemplateBase {
  id: string;
  /** Short title shown above the question. */
  title: string;
  /** The 'name' question, Hungarian. */
  question: string;
  /** The 'guess' question about one champion/item, Hungarian. */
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
    title: 'Item ára',
    question: 'Melyik item ára van a legközelebb ehhez?',
    ask: (n) => `Mennyibe kerül a(z) ${n}?`,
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
    question: 'Melyik champion attack range-e van a legközelebb ehhez?',
    ask: (n) => `Mennyi ${n} attack range-e?`,
    unit: '',
    scale: 50,
    value: (c) => c.stats.attackRange,
    format: (v) => num.format(v),
  },
  {
    id: 'champ-ms',
    pool: 'champion',
    title: 'Move speed',
    question: 'Melyik champion alap move speedje van a legközelebb ehhez?',
    ask: (n) => `Mennyi ${n} alap move speedje?`,
    unit: '',
    scale: 10,
    value: (c) => c.stats.moveSpeed,
    format: (v) => num.format(v),
  },
  {
    id: 'champ-hp',
    pool: 'champion',
    title: 'Alap HP',
    question: 'Melyik champion 1. szintű HP-ja van a legközelebb ehhez?',
    ask: (n) => `Mennyi ${n} HP-ja 1. szinten?`,
    unit: 'HP',
    scale: 40,
    value: (c) => c.stats.hp,
    format: (v) => `${num.format(v)} HP`,
  },
  {
    id: 'champ-year',
    pool: 'champion',
    title: 'Megjelenés',
    question: 'Melyik champion jelent meg ebben az évben (vagy legközelebb hozzá)?',
    ask: (n) => `Melyik évben jelent meg ${n}?`,
    unit: '',
    scale: 2,
    value: (c) => (c.releaseDate ? Number(c.releaseDate.slice(0, 4)) : null),
    format: (v) => String(v),
  },
  {
    id: 'champ-skins',
    pool: 'champion',
    title: 'Skinek',
    question: 'Melyik championnak van legközelebb ennyi skinje (chromák nélkül)?',
    ask: (n) => `${n}: hány skinje van (chromák nélkül)?`,
    unit: 'skin',
    scale: 4,
    value: (c) => c.skins,
    format: (v) => `${v} skin`,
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
