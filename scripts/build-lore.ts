/**
 * Builds src/data/lore.json (champion height and age) from fan-compiled
 * lists kept verbatim in scripts/lore-sources/. Riot publishes no official
 * numbers for most champions, so several fan sources are combined:
 *
 * - Height: the average of every source that gives one (gods and ascended
 *   can grow, so fans disagree). A source listing several forms counts with
 *   the one closest to the others. Lengths, wingspans and form-only entries
 *   (Gnar, Zac, Kayn…) are skipped.
 * - Official heights (the Arcane account's chart) replace the fan average.
 * - Age: the midpoint of each concrete reading (a number, a range, "around
 *   35", "late 20s"), averaged. Bounds ("at least 181", "over 1000",
 *   "almost 200") and LeagueFeed's brackets are shared by whole groups of
 *   champions, so averaging them gave identical ages (Nami, Rakan and Rengar
 *   all 181): they only serve as a check, never as the value. Vague ages are
 *   skipped, and so are champions whose readings are over 3× apart.
 * - EXCLUDED: champions whose numbers depend on who you count (an Aspect's
 *   host is mortal, the Aspect inside is ancient).
 *
 * Run: npm run build-lore
 */
import { readFile, writeFile } from 'node:fs/promises';
import type { Champion } from '../src/data/types.ts';

const SRC = new URL('./lore-sources/', import.meta.url);
const OUT = new URL('../src/data/lore.json', import.meta.url);

const SOURCES = {
  esportsnetHeight: 'https://www.esports.net/news/lol/league-of-legends-champions-height',
  esportsnetAge: 'https://www.esports.net/news/lol/league-of-legends-champions-ages/',
  esportstales: 'https://www.esportstales.com/league-of-legends/champions-heights-and-weights',
  gameriv: 'https://gameriv.com/league-of-legends-champion-height-and-weight-list/',
  leaguefeed: 'https://leaguefeed.net/champion-weight-height-age-chart/',
  arcaneOfficial: 'https://gameriv.com/all-arcane-characters-height-officially-revealed/ (@arcaneshow, 2022-08-04)',
};

/** Numbers we leave out on purpose, with the reason. */
const EXCLUDED: Record<string, { age?: string; height?: string }> = {
  Leona: { age: 'Aspect of the Sun host: mortal host or millennia-old Aspect' },
  Diana: { age: 'Aspect of the Moon host: mortal host or millennia-old Aspect' },
  Pantheon: { age: 'Atreus carries the Aspect of War; sources mix the two' },
  Kled: { age: 'a yordle with no age in the lore; the sources only guess an era' },
};

const simplify = (s: string): string => s.normalize('NFD').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();

async function rows(file: string): Promise<string[][]> {
  const text = await readFile(new URL(file, SRC), 'utf8');
  return text
    .split('\n')
    .filter((l) => l.trim() && !l.startsWith('#'))
    .map((l) => l.split('|').map((c) => c.trim()));
}

/** "Veigar (without hat)" → "veigar". */
const baseName = (n: string): string => simplify(n.replace(/\(.*\)/, ''));

/** A loose age reading: [low, high] years, or null when too vague to use. */
export function ageRange(s: string): [number, number] | null {
  const t = s.toLowerCase().replace(/,/g, '').replace(/'/g, '');
  if (/unclear|immune|less than|up to|hundreds|couple|several|few|millennia|centuries|decades|at death|appears|potentially thousands|immortal|challenging|likely/.test(t)) return null;
  // "almost 10000", "over 1000", "at least 181", "1000+" → that number
  let m = t.match(/(\d+)\s*(?:-|to)\s*(\d+)/);
  if (m) return [Number(m[1]), Number(m[2])];
  if (/\d0s/.test(t)) {
    // "late 20s" → 20s; "early 300s" → 300s (a century: steps of 100/3)
    const base = Number(t.match(/(\d+0)s/)![1]);
    const span = base >= 100 ? 99 : 9;
    const part = t.match(/(early|mid|late)/)?.[1];
    const third = Math.round(span / 3);
    return part === 'early' ? [base, base + third] : part === 'mid' ? [base + third, base + 2 * third] : part === 'late' ? [base + 2 * third, base + span] : [base, base + span];
  }
  m = t.match(/(\d+)/);
  return m ? [Number(m[1]), Number(m[1])] : null;
}

/** A reading that only bounds the age ("at least 181", "over 1000", "1000+"). */
// an era shared by a whole group ("starting from about 7000-9000 years ago": every Void champion)
const isBound = (s: string): boolean => /at ?least|over|almost|nearly|\+|potentially|years ago/i.test(s);

/** GameRiv-style height: feet'inches (its metric column has typos), else cm. */
export function feetHeight(s: string): number | null {
  if (/unknown|infinite|wingspan|long|across|space|spirit|nightmare|size/i.test(s)) return null;
  const ft = s.match(/^~?(\d+)\s*(?:'|feet)\s*(\d+)?/);
  if (ft) return Math.round((Number(ft[1]) * 12 + Number(ft[2] ?? 0)) * 2.54) / 100;
  const cm = s.match(/([\d.]+)\s*cm/);
  return cm ? Number(cm[1]) / 100 : null;
}

const mid = (r: [number, number]): number => (r[0] + r[1]) / 2;
const mean = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;
/** Round to 3 significant digits. */
const round3 = (v: number): number => Number(v.toPrecision(3));

type Readings = Map<string, number[][]>; // champion key → one list of candidates per source

function add(map: Readings, key: string, source: number, v: number): void {
  const list = map.get(key) ?? [];
  (list[source] ??= []).push(v);
  map.set(key, list);
}

async function main(): Promise<void> {
  const champions = JSON.parse(await readFile(new URL('../src/data/champions.json', import.meta.url), 'utf8')) as Champion[];
  const byKey = new Map(champions.map((c) => [simplify(c.name), c]));
  byKey.set('nunu', byKey.get(simplify('Nunu & Willump'))!);

  const heights: Readings = new Map();
  const ages = new Map<string, { values: number[]; checks: number[]; texts: string[] }>();
  const skipped: string[] = [];

  // --- heights: 0 esports.net, 1 esportstales, 2 gameriv
  for (const [name, h] of await rows('heights-esportsnet.txt')) {
    const m = h.match(/^([\d.]+) meters/);
    if (m && !/form|\(wingspan\)/i.test(h)) add(heights, simplify(name), 0, Number(m[1]));
    else skipped.push(`height ${name} (esports.net): ${h}`);
  }
  for (const [name, h] of await rows('heights-ages-esportstales.txt')) {
    const m = h.match(/\/\s*([\d.]+)m/);
    if (m && !/length|claw to tail|long\)/i.test(name + h)) add(heights, baseName(name), 1, Number(m[1]));
  }
  for (const [name, h] of await rows('heights-gameriv.txt')) {
    const v = feetHeight(h);
    if (v !== null && !/form/i.test(h)) add(heights, simplify(name), 2, v);
  }

  // --- ages: esports.net and esportstales count alone; leaguefeed only supports
  const readAges = async (file: string, col: number, strong: boolean) => {
    const seen = new Set<string>();
    for (const row of await rows(file)) {
      const key = baseName(row[0]);
      if (seen.has(key)) continue; // a champion listed twice (forms): first row
      seen.add(key);
      const r = row[col] ? ageRange(row[col]) : null;
      if (!r) continue;
      const a = ages.get(key) ?? { values: [], checks: [], texts: [] };
      (strong && !isBound(row[col]) ? a.values : a.checks).push(mid(r));
      a.texts.push(row[col]);
      ages.set(key, a);
    }
  };
  await readAges('ages-esportsnet.txt', 1, true);
  await readAges('heights-ages-esportstales.txt', 2, true);
  await readAges('ages-leaguefeed.txt', 1, false);

  const out: Record<string, { height?: number; age?: number }> = {};

  for (const [key, perSource] of heights) {
    const champ = byKey.get(key);
    if (!champ) continue;
    if (EXCLUDED[champ.id]?.height) continue;
    const singles = perSource.filter((l) => l?.length === 1).map((l) => l[0]);
    const anchor = singles.length ? mean(singles) : perSource.find((l) => l)![0];
    // a source with several forms counts with the one closest to the others
    const picks = perSource.filter(Boolean).map((l) => l.reduce((a, b) => (Math.abs(b - anchor) < Math.abs(a - anchor) ? b : a)));
    (out[champ.id] ??= {}).height = round3(mean(picks));
  }

  // official numbers win over fan averages
  const officialHeight: string[] = [];
  for (const [name, cm] of await rows('heights-official-arcane.txt')) {
    const champ = byKey.get(simplify(name));
    if (champ) {
      (out[champ.id] ??= {}).height = Number(cm) / 100;
      officialHeight.push(champ.id);
    }
    else skipped.push(`official height ${name}: no such champion`);
  }

  for (const [key, a] of ages) {
    const champ = byKey.get(key);
    if (!champ) continue;
    if (EXCLUDED[champ.id]?.age) {
      skipped.push(`age ${champ.name}: ${EXCLUDED[champ.id].age}`);
      continue;
    }
    if (a.values.length === 0) {
      skipped.push(`age ${champ.name}: only bounds or brackets (${a.texts.join(' / ')})`);
      continue;
    }
    const all = [...a.values, ...a.checks];
    if (Math.max(...all) > Math.min(...all) * 3) {
      skipped.push(`age ${champ.name}: sources too far apart (${a.texts.join(' / ')})`);
      continue;
    }
    (out[champ.id] ??= {}).age = Math.round(mean(a.values));
  }

  const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
  const lore = {
    note: 'Fan-compiled lore numbers (Riot publishes no official list), averaged over several fan sources. See scripts/build-lore.ts.',
    sources: SOURCES,
    excluded: EXCLUDED,
    officialHeight: officialHeight.sort(),
    champions: sorted,
  };
  await writeFile(OUT, JSON.stringify(lore, null, 1) + '\n');
  const n = (k: 'height' | 'age') => Object.values(out).filter((v) => v[k] !== undefined).length;
  console.log(`lore.json: ${n('height')} heights, ${n('age')} ages`);
  for (const s of skipped) console.log(`skipped ${s}`);
  const missing = champions.filter((c) => !out[c.id]).map((c) => c.name);
  if (missing.length) console.log(`no data in any source: ${missing.join(', ')}`);
}

await main();
