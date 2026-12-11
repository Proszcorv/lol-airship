/** Shapes of the build-time snapshots in this folder (see scripts/fetch-data.ts). */

export interface Champion {
  id: string;
  name: string;
  title: string;
  tags: string[];
  resource: string;
  /** Home region from Riot Universe; unaffiliated champions are 'Runeterra'. */
  region: string;
  /** YYYY-MM-DD, from the League of Legends Wiki. */
  releaseDate: string;
  /** Skins excluding the default one and chromas. */
  skins: number;
  blueEssence: number | null;
  rp: number | null;
  stats: {
    hp: number;
    hpPerLevel: number;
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
