/**
 * Builds src/data/lore.json (champion height and age) from fan-compiled
 * lists kept verbatim in scripts/lore-sources/. Riot publishes no official
 * numbers for most champions, so the two sources are combined:
 *
 * - Height: from esports.net; where esportstales differs by more than 10%
 *   (gods and ascended can grow, so fans disagree) the two are averaged.
 *   Champions listed only by form (Gnar, Zac, Kayn…) or wingspan are skipped.
 * - Age: the midpoint of each source's reading ("almost 10,000" → 10000),
 *   averaged over both sources. Vague ages ("hundreds of years", "unclear")
 *   are skipped, and so are champions whose two ages are over 3× apart.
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
  if (/unclear|immune|less than|up to|hundreds|couple|several|few|millennia|centuries|decades|at death/.test(t)) return null;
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

const mid = (r: [number, number]): number => (r[0] + r[1]) / 2;
/** Round to 3 significant digits (heights) or whole years (ages). */
const round3 = (v: number): number => Number(v.toPrecision(3));

async function main(): Promise<void> {
  const champions = JSON.parse(await readFile(new URL('../src/data/champions.json', import.meta.url), 'utf8')) as Champion[];
  const byName = new Map(champions.map((c) => [simplify(c.name), c]));
  byName.set('nunu', byName.get(simplify('Nunu & Willump'))!);

  const tales = await rows('heights-ages-esportstales.txt');
  const taleHeights = new Map<string, number[]>();
  const taleAges = new Map<string, string>();
  for (const [name, h, age] of tales) {
    const key = baseName(name);
    const m = h.match(/\/\s*([\d.]+)m/);
    if (m) taleHeights.set(key, [...(taleHeights.get(key) ?? []), Number(m[1])]);
    if (age && !taleAges.has(key)) taleAges.set(key, age);
  }

  const out: Record<string, { height?: number; age?: number }> = {};
  const skipped: string[] = [];
  const averaged: string[] = [];

  // Heights: when the lists disagree (gods and ascended can grow), use the average.
  for (const [name, h] of await rows('heights-esportsnet.txt')) {
    const champ = byName.get(simplify(name));
    const m = h.match(/^([\d.]+) meters/);
    if (!champ || !m || /form|\(wingspan\)/i.test(h)) {
      skipped.push(`height ${name}: ${h}`);
      continue;
    }
    const v = Number(m[1]);
    const others = taleHeights.get(simplify(name));
    // a champion with several forms in the other list: compare with the closest one
    const other = others?.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
    let height = v;
    if (other !== undefined && Math.abs(other - v) / v > 0.1) {
      height = round3((v + other) / 2);
      averaged.push(`height ${name}: ${v} / ${other} → ${height} m`);
    }
    (out[champ.id] ??= {}).height = height;
  }

  // Ages: average the two readings; skip when they are more than 3× apart
  // (that is a disagreement about who the champion is, not about a number).
  for (const [name, a] of await rows('ages-esportsnet.txt')) {
    const champ = byName.get(simplify(name));
    const r = ageRange(a);
    const otherText = taleAges.get(simplify(name));
    const other = otherText ? ageRange(otherText) : null;
    if (!champ || (!r && !other)) {
      skipped.push(`age ${name}: ${a}${otherText ? ` / ${otherText}` : ''}`);
      continue;
    }
    const values = [r, other].filter((x): x is [number, number] => x !== null).map(mid);
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    if (hi > lo * 3) {
      skipped.push(`age ${name}: ${a} vs ${otherText}`);
      continue;
    }
    const age = Math.round(values.reduce((s, x) => s + x, 0) / values.length);
    if (values.length > 1 && hi !== lo) averaged.push(`age ${name}: ${a} / ${otherText} → ${age}`);
    (out[champ.id] ??= {}).age = age;
  }

  const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
  const lore = {
    note: 'Fan-compiled lore numbers (Riot publishes no official list); values of two sources averaged. See scripts/build-lore.ts.',
    sources: SOURCES,
    champions: sorted,
  };
  await writeFile(OUT, JSON.stringify(lore, null, 1) + '\n');
  const n = (k: 'height' | 'age') => Object.values(out).filter((v) => v[k] !== undefined).length;
  console.log(`lore.json: ${n('height')} heights, ${n('age')} ages`);
  for (const s of averaged) console.log(`averaged ${s}`);
  for (const s of skipped) console.log(`skipped ${s}`);
}

await main();
