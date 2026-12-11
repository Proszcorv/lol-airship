/** Shapes of the build-time snapshots in this folder (see scripts/fetch-data.ts). */

export interface Champion {
  id: string;
  name: string;
  title: string;
  tags: string[];
  /** Data Dragon "partype" (Mana, Energy, Fury…); "None" when it has none. */
  resource: string;
  /** Home region from Riot Universe; unaffiliated champions are 'Runeterra'. */
  region: string;
  /** YYYY-MM-DD, from the League of Legends Wiki. */
  releaseDate: string;
  /** Skins excluding the default one and chromas: the champion's entries in skins.json. */
  skins: number;
  blueEssence: number | null;
  rp: number | null;
  /** Caveats about the numbers, e.g. Kled's HP without Skaarl. */
  notes?: string[];
  stats: {
    hp: number;
    hpPerLevel: number;
    /** 0 unless the resource is Mana (Data Dragon puts technical values there). */
    mana: number;
    armor: number;
    magicResist: number;
    attackDamage: number;
    attackSpeed: number;
    attackRange: number;
    moveSpeed: number;
  };
}

export interface Item {
  id: string;
  name: string;
  /** Where it is bought: Summoner's Rift, or (for mode-only items) ARAM / Arena. */
  mode: 'SR' | 'ARAM' | 'Arena';
  /** Total cost in gold. */
  gold: number;
  /** Combine cost on top of the components. */
  goldBase: number;
  sell: number;
  tags: string[];
  from: string[];
  depth: number;
  consumable: boolean;
  stats: Record<string, number>;
}

/** Fan-compiled lore numbers (scripts/build-lore.ts), by champion id. */
export interface Lore {
  note: string;
  sources: Record<string, string>;
  /** Numbers left out on purpose, with the reason. */
  excluded?: Record<string, { age?: string; height?: string }>;
  /** Champions whose height is official (the Arcane chart), not a fan estimate. */
  officialHeight?: string[];
  champions: Record<string, { height?: number; age?: number }>;
}

/** A champion skin (not the default look, not a chroma), from the League of Legends Wiki. */
export interface Skin {
  /** `<champion id>-<skin number>` */
  id: string;
  /** Champion id (as in champions.json). */
  champion: string;
  /** Full name, e.g. "Dynasty Ahri". */
  name: string;
  /** Release year. */
  year: number;
  /** Store price in `currency`; null for special/unpriced skins. */
  cost: number | null;
  /** RP for store skins; BE for the few Blue Essence skins; null when unpriced. */
  currency: 'RP' | 'BE' | null;
  /** Skin lines (wiki "set"), e.g. ["Star Guardian"]. */
  lines: string[];
}
