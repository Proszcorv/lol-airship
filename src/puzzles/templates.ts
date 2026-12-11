import { champions, items, lore, skins, type Champion, type Item } from '../data';

const num = new Intl.NumberFormat('en-US');

/** Question categories; one daily never repeats a category. */
export const CATEGORIES = ['Champion stats', 'Release', 'Skins', 'Item cost', 'Item stats', 'Regions', 'Height', 'Age'] as const;
export type Category = (typeof CATEGORIES)[number];

interface TemplateBase {
  id: string;
  category: Category;
  /** false: never asked as a 'name' round (too many champions share a value). */
  nameable?: false;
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
  /** Optional scale that grows with the true value (for answers spanning orders of magnitude). */
  scaleFor?: (truth: number) => number;
  format: (v: number) => string;
  /** Small print on the card (data scope / source); a default is used when missing. */
  note?: string;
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
  })
  | (TemplateBase & {
    /** Guess rounds only: a fixed list of subjects (skins, skin lines, regions). */
    pool: 'fixed';
    subjects: () => readonly Valued[];
  });

/** Templates that can also be played as 'name' rounds (they have a name pool). */
export type NameableTemplate = Exclude<ClosestTemplate, { pool: 'fixed' }>;
export const canName = (t: ClosestTemplate): t is NameableTemplate => t.pool !== 'fixed' && t.nameable !== false;

/** Build a subject list once, on first use. */
function lazy(make: () => Valued[]): () => readonly Valued[] {
  let cache: Valued[] | null = null;
  return () => (cache ??= make());
}

/** Wiki 'sets' that are not real skin lines. */
const NOT_A_LINE = new Set(['Legacy']);
const ITEM_NOTE = "Summoner's Rift, ARAM and Arena items of the current patch count.";
const SKIN_NOTE = 'Skin data from the League of Legends Wiki.';
const LORE_NOTE = 'Fan estimate from community lore charts; Riot has no official list.';

/** Champions with a fan-compiled lore number (see scripts/build-lore.ts). */
function loreSubjects(key: 'height' | 'age', keep: (v: number) => boolean, map = (v: number) => v): Valued[] {
  return champions.flatMap((c) => {
    const v = lore.champions[c.id]?.[key];
    return v !== undefined && keep(v) ? [{ id: `${key}:${c.id}`, name: c.name, value: map(v) }] : [];
  });
}
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const gold = (v: number) => `${num.format(v)} gold`;

/**
 * "Which item gives closest to 30 Armor?" / "How much Armor does Thornmail
 * give?". Items without the stat count as 0, so any item is a valid answer.
 */
function itemStat(id: string, key: string, stat: string, scale: number): ClosestTemplate[] {
  return [{
    id,
    category: 'Item stats',
    pool: 'item',
    title: stat,
    question: `Which item gives closest to this much ${stat}?`,
    ask: (n) => `How much ${stat} does ${n} give?`,
    unit: stat,
    scale,
    value: (i) => i.stats[key] ?? 0,
    targetable: (i) => (i.stats[key] ?? 0) > 0,
    format: (v) => `${num.format(v)} ${stat}`,
    note: ITEM_NOTE,
  }];
}

export const CLOSEST_TEMPLATES: readonly ClosestTemplate[] = [
  {
    id: 'item-gold',
    category: 'Item cost',
    pool: 'item',
    title: 'Item cost',
    question: 'Which item costs closest to this?',
    ask: (n) => `How much does ${n} cost?`,
    unit: 'gold',
    scale: 200,
    value: (i) => i.gold,
    // mode items cluster on a few prices (most Arena items cost 2750)
    targetable: (i) => i.mode === 'SR' && !i.consumable && i.gold >= 300,
    format: gold,
  },
  ...itemStat('item-armor', 'FlatArmorMod', 'Armor', 5),
  ...itemStat('item-mr', 'FlatSpellBlockMod', 'Magic Resist', 5),
  ...itemStat('item-ad', 'FlatPhysicalDamageMod', 'Attack Damage', 5),
  ...itemStat('item-ap', 'FlatMagicDamageMod', 'Ability Power', 10),
  ...itemStat('item-hp', 'FlatHPPoolMod', 'Health', 50),
  {
    id: 'champ-range',
    category: 'Champion stats',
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
    category: 'Champion stats',
    // dozens of champions share 345 or 340: only good as a 'how much?' round
    nameable: false,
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
    category: 'Champion stats',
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
    category: 'Release',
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
    category: 'Skins',
    pool: 'champion',
    title: 'Skins',
    question: 'Which champion has closest to this many skins (chromas not counted)?',
    ask: (n) => `How many skins does ${n} have (chromas not counted)?`,
    unit: 'skins',
    scale: 4,
    value: (c) => c.skins,
    format: (v) => count(v, 'skin'),
  },
  {
    id: 'skin-year',
    category: 'Skins',
    pool: 'fixed',
    title: 'Skin release',
    question: '',
    ask: (n) => `In which year was ${n} released?`,
    unit: '',
    scale: 1.5,
    subjects: lazy(() => skins.map((s) => ({ id: s.id, name: s.name, value: s.year }))),
    format: (v) => String(v),
    note: SKIN_NOTE,
  },
  {
    id: 'skin-cost',
    category: 'Skins',
    pool: 'fixed',
    title: 'Skin price',
    question: '',
    ask: (n) => `How much RP does ${n} cost?`,
    unit: 'RP',
    scale: 150,
    // Half of all skins cost 1350 RP, so "1350" would nearly always win:
    // every price tier gets the same share of questions instead.
    subjects: lazy(() => {
      const tiers = new Map<number, Valued[]>();
      for (const s of skins) {
        if (s.currency !== 'RP' || s.cost === null || s.cost < 390) continue;
        tiers.set(s.cost, [...(tiers.get(s.cost) ?? []), { id: s.id, name: s.name, value: s.cost }]);
      }
      const PER_TIER = 60;
      return [...tiers.values()].flatMap((list) =>
        list.length <= PER_TIER ? list : Array.from({ length: PER_TIER }, (_, i) => list[Math.floor((i * list.length) / PER_TIER)]));
    }),
    format: (v) => `${num.format(v)} RP`,
    note: `Original store price. ${SKIN_NOTE}`,
  },
  {
    id: 'skin-line',
    category: 'Skins',
    pool: 'fixed',
    title: 'Skin line',
    question: '',
    ask: (n) => `How many skins are in the ${n} skin line?`,
    unit: 'skins',
    scale: 3,
    subjects: lazy(() => {
      const size = new Map<string, number>();
      for (const s of skins) {
        // the wiki splits some lines by season ("Star Guardian Season 4"); count the whole line
        const lines = new Set(s.lines.map((l) => l.replace(/ Season \d+$/, '')).filter((l) => !NOT_A_LINE.has(l)));
        for (const l of lines) size.set(l, (size.get(l) ?? 0) + 1);
      }
      return [...size].filter(([, n]) => n >= 5).map(([l, n]) => ({ id: `line:${l}`, name: l, value: n }));
    }),
    format: (v) => count(v, 'skin'),
    note: `Champion skins only, chromas not counted. ${SKIN_NOTE}`,
  },
  {
    id: 'region-size',
    category: 'Regions',
    pool: 'fixed',
    title: 'Region',
    question: '',
    ask: (n) => `How many champions come from ${n}?`,
    unit: 'champions',
    scale: 2,
    subjects: lazy(() => {
      const size = new Map<string, number>();
      for (const c of champions) if (c.region !== 'Runeterra') size.set(c.region, (size.get(c.region) ?? 0) + 1);
      return [...size].map(([r, n]) => ({ id: `region:${r}`, name: r, value: n }));
    }),
    format: (v) => count(v, 'champion'),
    note: 'Home regions as listed on Universe of League of Legends.',
  },
  {
    id: 'lore-height',
    category: 'Height',
    pool: 'fixed',
    title: 'Height',
    question: '',
    ask: (n) => `How tall is ${n} (in cm)?`,
    unit: 'cm',
    scale: 6,
    subjects: lazy(() => loreSubjects('height', (m) => m <= 3, (m) => Math.round(m * 100))),
    format: (v) => `${num.format(v)} cm`,
    note: LORE_NOTE,
  },
  {
    id: 'lore-giant',
    category: 'Height',
    pool: 'fixed',
    title: 'Giant height',
    question: '',
    ask: (n) => `How tall is ${n} (in meters)?`,
    unit: 'm',
    scale: 1,
    // a 100 m colossus is judged in tens of meters, a 4 m one in meters
    scaleFor: (v) => Math.max(0.6, v * 0.12),
    subjects: lazy(() => loreSubjects('height', (m) => m > 3, (m) => Math.round(m))),
    format: (v) => `${num.format(v)} m`,
    note: LORE_NOTE,
  },
  {
    id: 'lore-age',
    category: 'Age',
    pool: 'fixed',
    title: 'Age',
    question: '',
    ask: (n) => `How old is ${n}?`,
    unit: 'years',
    scale: 3,
    // a 9-year-old is judged in years, a 10,000-year-old in centuries
    scaleFor: (v) => Math.max(3, v * 0.1),
    subjects: lazy(() => loreSubjects('age', () => true)),
    format: (v) => count(v, 'year'),
    note: LORE_NOTE,
  },
];

/** The banding scale of a template for a given true value. */
export const scaleOf = (t: ClosestTemplate, truth: number): number => t.scaleFor?.(truth) ?? t.scale;

export interface Valued {
  id: string;
  name: string;
  value: number;
}

/** An item's name, with its mode when it is not a Summoner's Rift item. */
export const itemLabel = (i: Item): string => (i.mode === 'SR' ? i.name : `${i.name} (${i.mode})`);

/** Every entity of the template's pool that has a value, with that value. */
export function valuesOf(t: ClosestTemplate, onlyTargetable = false): Valued[] {
  const out: Valued[] = [];
  if (t.pool === 'fixed') return [...t.subjects()];
  if (t.pool === 'champion') {
    for (const c of champions) {
      const v = t.value(c);
      if (v !== null && (!onlyTargetable || (t.targetable?.(c) ?? true))) out.push({ id: c.id, name: c.name, value: v });
    }
  } else {
    for (const i of items) {
      const v = t.value(i);
      if (v !== null && (!onlyTargetable || (t.targetable?.(i) ?? true))) out.push({ id: i.id, name: itemLabel(i), value: v });
    }
  }
  return out;
}
