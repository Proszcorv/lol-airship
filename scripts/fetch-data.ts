/**
 * Build-time data snapshot. Run with `npm run fetch-data` (Node 22.6+ runs
 * TypeScript directly). Writes src/data/*.json, which are committed; the game
 * itself never calls an external API.
 *
 * Sources, per field (also written to src/data/meta.json):
 * - Riot Data Dragon: names, titles, tags, base stats, skins, item gold/stats.
 * - League of Legends Wiki (Module:ChampionData/data, CC BY-SA 3.0):
 *   release date, Blue Essence and RP price.
 * - Riot Universe (universe-meeps search index): home region (faction).
 */
import { mkdir, writeFile } from 'node:fs/promises';
import type { Champion, Item, Skin } from '../src/data/types.ts';

const UA = { 'User-Agent': 'lol-airship-data-snapshot/0.1 (hobby project, build-time only)' };
const DDRAGON = 'https://ddragon.leagueoflegends.com';
const WIKI_MODULE = 'https://wiki.leagueoflegends.com/en-us/Module:ChampionData/data';
const SKIN_MODULE = 'https://wiki.leagueoflegends.com/en-us/Module:SkinData/data';
const UNIVERSE = 'https://universe-meeps.leagueoflegends.com/v1/en_us/search/index.json';
/** Summoner's Rift map id in Data Dragon. */
/** The most an RP skin costs (Ultimate); higher prices are Blue Essence. */
const MAX_RP_SKIN = 3250;

/** Caveats kept next to a champion's numbers. */
const CHAMPION_NOTES: Record<string, string[]> = {
  Kled: ['Base HP is Kled alone; Skaarl has a separate health bar.'],
};

const SR = '11';
const ARAM = '12';
const ARENA = '30';
/**
 * ARAM-only starter items that Data Dragon still flags as Summoner's Rift.
 * Checked by hand against the wiki; revisit when items change.
 */
const NOT_ON_SR = new Set(['3177', '3184', '2051', '3112']);

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return (await res.json()) as T;
}

async function getText(url: string): Promise<string> {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

// ------------------------------------------------------------ raw shapes

interface DDChampion {
  id: string;
  key: string;
  name: string;
  title: string;
  tags: string[];
  partype: string;
  stats: Record<string, number>;
  skins: { num: number; name: string; parentSkin?: number | null }[];
}

interface DDItem {
  name: string;
  plaintext?: string;
  from?: string[];
  into?: string[];
  gold: { base: number; total: number; sell: number; purchasable: boolean };
  tags: string[];
  maps: Record<string, boolean>;
  stats: Record<string, number>;
  depth?: number;
  inStore?: boolean;
  hideFromAll?: boolean;
  requiredChampion?: string;
  requiredAlly?: string;
  consumed?: boolean;
}

interface WikiChampion {
  key: number;
  date?: string;
  be?: number;
  rp?: number;
  range?: number;
  ms?: number;
}

interface UniverseIndex {
  champions: { slug: string; name: string; 'associated-faction-slug': string }[];
  factions: { slug: string; name: string }[];
}


// ------------------------------------------------------------ wiki parsing

/**
 * The wiki module is a Lua table. We only need a few scalar fields from each
 * champion block, so a block split plus field regexes is enough.
 */
function parseWiki(lua: string): Map<number, WikiChampion> {
  const out = new Map<number, WikiChampion>();
  const blocks = lua.split(/\n {2}\["[^"]+"\] = \{/).slice(1);
  const num = (block: string, field: string): number | undefined => {
    const m = block.match(new RegExp(`\\["${field}"\\]\\s*=\\s*(-?[\\d.]+)`));
    return m ? Number(m[1]) : undefined;
  };
  for (const block of blocks) {
    const key = num(block, 'id');
    if (key === undefined) continue;
    const date = block.match(/\["date"\]\s*=\s*"(\d{4}-\d{2}-\d{2})"/)?.[1];
    out.set(key, { key, date, be: num(block, 'be'), rp: num(block, 'rp'), range: num(block, 'range'), ms: num(block, 'ms') });
  }
  return out;
}

type Lua = string | number | boolean | null | Lua[] | { [k: string]: Lua };

/**
 * A small reader for the Lua table literals of wiki data modules (strings,
 * numbers, booleans, nil, nested tables with ["key"] = or positional
 * values). Enough for Module:SkinData/data, which nests too deep for regexes.
 */
function parseLua(src: string): Lua {
  let i = src.indexOf('{');
  const ws = () => {
    for (;;) {
      while (/\s/.test(src[i] ?? '')) i++;
      if (src.startsWith('--', i)) {
        const nl = src.indexOf('\n', i);
        i = nl < 0 ? src.length : nl;
      } else return;
    }
  };
  const str = (): string => {
    const q = src[i++];
    let out = '';
    while (src[i] !== q) {
      if (src[i] === '\\') {
        const c = src[++i];
        out += c === 'n' ? '\n' : c;
      } else out += src[i];
      i++;
    }
    i++;
    return out;
  };
  const value = (): Lua => {
    ws();
    const c = src[i];
    if (c === '{') return table();
    if (c === '"' || c === "'") return str();
    const m = /^(-?\d+(?:\.\d+)?|true|false|nil)/.exec(src.slice(i, i + 32));
    if (!m) throw new Error(`Lua parse error at ${i}: ${src.slice(i, i + 40)}`);
    i += m[0].length;
    return m[0] === 'true' ? true : m[0] === 'false' ? false : m[0] === 'nil' ? null : Number(m[0]);
  };
  const table = (): Lua => {
    i++; // {
    const keyed: Record<string, Lua> = {};
    const list: Lua[] = [];
    for (;;) {
      ws();
      if (src[i] === '}') {
        i++;
        break;
      }
      if (src[i] === '[') {
        i++;
        ws();
        const k = src[i] === '"' || src[i] === "'" ? str() : String(value());
        ws();
        i++; // ]
        ws();
        i++; // =
        keyed[k] = value();
      } else {
        list.push(value());
      }
      ws();
      if (src[i] === ',' || src[i] === ';') i++;
    }
    return list.length && !Object.keys(keyed).length ? list : Object.keys(keyed).length ? keyed : list;
  };
  return value();
}

interface WikiSkin {
  id?: number;
  availability?: string;
  cost?: number | string;
  release?: string;
  set?: string[];
  formatname?: string;
}

const simplify = (s: string): string => s.normalize('NFD').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();

// ------------------------------------------------------------ main

async function main(): Promise<void> {
  const [patch] = await getJson<string[]>(`${DDRAGON}/api/versions.json`);
  console.log(`Data Dragon patch ${patch}`);

  const [champFull, itemFile, wikiLua, universe, skinLua] = await Promise.all([
    getJson<{ data: Record<string, DDChampion> }>(`${DDRAGON}/cdn/${patch}/data/en_US/championFull.json`),
    getJson<{ data: Record<string, DDItem> }>(`${DDRAGON}/cdn/${patch}/data/en_US/item.json`),
    getText(`${WIKI_MODULE}?action=raw`),
    getJson<UniverseIndex>(UNIVERSE),
    getText(`${SKIN_MODULE}?action=raw`),
  ]);

  const wiki = parseWiki(wikiLua);
  const factionName = new Map(universe.factions.map((f) => [f.slug, f.name]));
  const regionBySlug = new Map<string, string>();
  for (const c of universe.champions) {
    const slug = c['associated-faction-slug'];
    const region = slug === 'unaffiliated' ? 'Runeterra' : factionName.get(slug) ?? slug;
    regionBySlug.set(simplify(c.slug), region);
    regionBySlug.set(simplify(c.name), region);
  }

  const warnings: string[] = [];
  const champions: Champion[] = [];
  for (const c of Object.values(champFull.data)) {
    const w = wiki.get(Number(c.key));
    const region = regionBySlug.get(simplify(c.id)) ?? regionBySlug.get(simplify(c.name));
    if (!w?.date) warnings.push(`${c.name}: no release date on the wiki`);
    if (!region) warnings.push(`${c.name}: no region in Universe`);
    const s = c.stats;
    if (w?.range !== undefined && w.range !== s.attackrange) warnings.push(`${c.name}: attack range DDragon ${s.attackrange} vs wiki ${w.range}`);
    if (w?.ms !== undefined && w.ms !== s.movespeed) warnings.push(`${c.name}: move speed DDragon ${s.movespeed} vs wiki ${w.ms}`);
    champions.push({
      id: c.id,
      name: c.name,
      title: c.title,
      tags: c.tags,
      resource: c.partype || 'None',
      region: region ?? 'Runeterra',
      releaseDate: w?.date ?? '',
      // counted from skins.json below, so the two always agree
      skins: 0,
      blueEssence: w?.be ?? null,
      rp: w?.rp ?? null,
      ...(CHAMPION_NOTES[c.id] ? { notes: CHAMPION_NOTES[c.id] } : {}),
      stats: {
        hp: s.hp,
        hpPerLevel: s.hpperlevel,
        // Data Dragon keeps technical values in mp for other resources
        // (Viego 10000, Rengar 4, Vladimir 2, Bel'Veth 45)
        mana: c.partype === 'Mana' ? s.mp : 0,
        armor: s.armor,
        magicResist: s.spellblock,
        attackDamage: s.attackdamage,
        attackSpeed: s.attackspeed,
        attackRange: s.attackrange,
        moveSpeed: s.movespeed,
      },
    });
  }
  champions.sort((a, b) => a.name.localeCompare(b.name, 'en'));

  // Skins of current champions: released ones only, no default look, no
  // chromas, and only skins the client has (Data Dragon lists them by number):
  // that drops removed skins the wiki keeps for history (no number, e.g.
  // Crimson Akali), event-only looks (Pengu Garen) and skins the wiki still
  // calls upcoming (Prestige Classic Baron Kog'Maw).
  const clientSkins = new Map(Object.values(champFull.data).map((c) => [
    c.id,
    // chromas are listed as skins too; they have a parent skin
    new Set(c.skins.filter((k) => k.num !== 0 && k.parentSkin == null).map((k) => k.num)),
  ]));
  const today = new Date().toISOString().slice(0, 10);
  const champByName = new Map(champions.map((c) => [simplify(c.name), c]));
  const skinData = parseLua(skinLua) as Record<string, { skins?: Record<string, WikiSkin> }>;
  const skins: Skin[] = [];
  for (const [champName, entry] of Object.entries(skinData)) {
    const champ = champByName.get(simplify(champName));
    if (!champ) continue;
    for (const [skinName, s] of Object.entries(entry.skins ?? {})) {
      // a nil id (Lua) reads as null: a removed skin kept for history
      if (skinName === 'Original' || s.id == null || s.id === 0) continue;
      if (!s.release || !/^\d{4}-\d{2}-\d{2}$/.test(s.release) || s.release > today) continue;
      if (s.availability === 'Upcoming') continue;
      if (!clientSkins.get(champ.id)?.has(s.id)) {
        warnings.push(`${champ.name}: wiki skin ${skinName} (#${s.id}) is not in Data Dragon, left out`);
        continue;
      }
      const cost = typeof s.cost === 'number' && s.cost > 0 ? s.cost : null;
      skins.push({
        id: `${champ.id}-${s.id}`,
        champion: champ.id,
        name: s.formatname ?? `${skinName} ${champ.name}`,
        year: Number(s.release.slice(0, 4)),
        cost,
        // no RP skin costs more than 3250; the few above are Blue Essence
        // skins (Rustiest Blitzcrank, Urfwick 150000, Urf the Manatee 5000)
        currency: cost === null ? null : cost > MAX_RP_SKIN ? 'BE' : 'RP',
        lines: Array.isArray(s.set) ? s.set : [],
      });
    }
  }
  skins.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
  for (const c of champions) {
    c.skins = skins.filter((s) => s.champion === c.id).length;
    const listed = clientSkins.get(c.id)?.size ?? 0;
    if (listed !== c.skins) warnings.push(`${c.name}: ${listed} skins in Data Dragon, ${c.skins} released on the wiki`);
  }

  // Items buyable on Summoner's Rift by anyone. Ids over 4 digits are copies
  // for other modes (Arena etc.), even when flagged for SR; the same name can
  // appear under several ids, so keep the lowest.
  const buyable = (id: string, it: DDItem): boolean =>
    id.length <= 4 && !NOT_ON_SR.has(id) && Boolean(it.maps[SR]) && it.gold.purchasable && it.gold.total > 0 &&
    it.inStore !== false && !it.hideFromAll && !it.requiredChampion && !it.requiredAlly;
  // Items of the other current modes (ARAM / ARAM Mayhem, Arena), when the
  // name is not an SR item already. Mode placeholders are not real items.
  const PLACEHOLDER = /stat bonus|voucher|anvil|juice of|lucky dice|legendary .* item|prismatic item|^augment/i;
  const modeOf = (id: string, it: DDItem): 'ARAM' | 'Arena' | null => {
    if (!it.gold.purchasable || it.gold.total <= 0 || it.inStore === false || it.hideFromAll) return null;
    if (it.requiredChampion || it.requiredAlly || PLACEHOLDER.test(it.name) || /^66/.test(id)) return null;
    // map 12 still lists many removed items under 4-digit ids; the current
    // ARAM copies have ids 12xxxx
    if (it.maps[ARAM] && /^12\d{4}$/.test(id)) return 'ARAM';
    return it.maps[ARENA] && !it.maps[ARAM] ? 'Arena' : null;
  };
  const toItem = (id: string, it: DDItem, mode: Item['mode']): Item => ({
    id,
    name: it.name,
    mode,
    gold: it.gold.total,
    goldBase: it.gold.base,
    sell: it.gold.sell,
    tags: it.tags,
    from: it.from ?? [],
    depth: it.depth ?? 1,
    consumable: Boolean(it.consumed),
    stats: it.stats,
  });
  const entries = Object.entries(itemFile.data).sort(([a], [b]) => Number(a) - Number(b));
  const byName = new Map<string, Item>();
  for (const [id, it] of entries) {
    if (!buyable(id, it)) continue;
    // upgrades of items you cannot buy (support quest rewards) are not bought either
    if ((it.from ?? []).some((f) => !itemFile.data[f] || !buyable(f, itemFile.data[f]))) continue;
    if (byName.has(it.name)) continue;
    byName.set(it.name, toItem(id, it, 'SR'));
  }
  // ARAM before Arena: prefer the mode more players know
  for (const want of ['ARAM', 'Arena'] as const) {
    for (const [id, it] of entries) {
      const known = [...byName.keys()].some((n) => n.toLowerCase() === it.name.toLowerCase());
      if (known || modeOf(id, it) !== want) continue;
      byName.set(it.name, toItem(id, it, want));
    }
  }
  // recipes of mode items point at mode copies of SR items: use the kept ids
  const keptId = (f: string): string | null => {
    const n = itemFile.data[f]?.name;
    return n ? (byName.get(n)?.id ?? null) : null;
  };
  for (const item of byName.values()) item.from = item.from.map(keptId).filter((f): f is string => f !== null);
  const items = [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, 'en'));

  const meta = {
    patch,
    fetchedAt: new Date().toISOString().slice(0, 10),
    counts: { champions: champions.length, items: items.length, skins: skins.length },
    sources: {
      dataDragon: {
        url: `${DDRAGON}/cdn/${patch}/data/en_US/`,
        fields: ['champion name, title, tags, resource, stats, skins', 'item name, gold, tags, recipe, stats'],
        note: 'Riot Games. Not endorsed by Riot Games.',
      },
      leagueWiki: {
        url: WIKI_MODULE,
        fields: ['champion releaseDate', 'champion blueEssence', 'champion rp'],
        license: 'CC BY-SA 3.0',
      },
      leagueWikiSkins: {
        url: SKIN_MODULE,
        fields: ['skin name, release year, RP cost, skin lines'],
        license: 'CC BY-SA 3.0',
      },
      riotUniverse: {
        url: UNIVERSE,
        fields: ['champion region'],
        note: "'Unaffiliated' champions are stored as 'Runeterra'.",
      },
    },
  };

  const dir = new URL('../src/data/', import.meta.url);
  await mkdir(dir, { recursive: true });
  const write = (name: string, data: unknown) => writeFile(new URL(name, dir), JSON.stringify(data, null, 1) + '\n');
  await Promise.all([write('champions.json', champions), write('items.json', items), write('meta.json', meta), write('skins.json', skins)]);

  console.log(`${champions.length} champions, ${items.length} items, ${skins.length} skins`);
  for (const w of warnings) console.warn(`warning: ${w}`);
}

await main();
