/**
 * Builds src/data/lore.json (champion height and age) from fan-compiled
 * lists kept verbatim in scripts/lore-sources/. Riot publishes no official
 * numbers for most champions, so only values the sources agree on are used:
 *
 * - Height: the newer list (esports.net) gives the value. It is kept when the
 *   other list (esportstales) has it within 10%, or does not list the
 *   champion at all. Forms and ranges (Gnar, Zac, Kayn, wingspans…) are skipped.
 * - Age: an exact number or a narrow range (its midpoint) from esports.net,
 *   unless esportstales clearly contradicts it. Vague ages ("hundreds of
 *   years", "unclear", "at least…") are skipped.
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

/** A loose age reading: [low, high] years, or null when vague. */
export function ageRange(s: string): [number, number] | null {
  const t = s.toLowerCase().replace(/,/g, '').replace(/'/g, '');
  if (/unclear|immune|less than|at ?least|over|up to|hundreds|couple|several|few|nearly|almost|millennia|centuries|decades|potentially|at death|\+/.test(t)) return null;
  let m = t.match(/(\d+)\s*(?:-|to)\s*(\d+)/);
  if (m) return [Number(m[1]), Number(m[2])];
  m = t.match(/(early|mid|late)?\s*(?:to (?:early|mid|late)\s*)?(\d+)0?s\b/);
  if (m && /\d0s/.test(t)) {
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

  for (const [name, h] of await rows('heights-esportsnet.txt')) {
    const champ = byName.get(simplify(name));
    const m = h.match(/^([\d.]+) meters \/ [\d.]+ inches$/);
    if (!champ || !m) {
      skipped.push(`height ${name}: ${h}`);
      continue;
    }
    const v = Number(m[1]);
    const other = taleHeights.get(simplify(name));
    if (other && !other.some((o) => Math.abs(o - v) / v <= 0.1)) {
      skipped.push(`height ${name}: ${v} m vs ${other.join('/')} m`);
      continue;
    }
    (out[champ.id] ??= {}).height = v;
  }

  for (const [name, a] of await rows('ages-esportsnet.txt')) {
    const champ = byName.get(simplify(name));
    const r = ageRange(a);
    // exact, or a range narrow enough to guess at (≤ 6 years or ≤ 10%)
    if (!champ || !r || !(r[1] - r[0] <= 6 || (r[1] - r[0]) / r[1] <= 0.1)) {
      skipped.push(`age ${name}: ${a}`);
      continue;
    }
    const v = Math.round((r[0] + r[1]) / 2);
    const otherText = taleAges.get(simplify(name));
    const other = otherText ? ageRange(otherText) : null;
    if (other && (v < other[0] * 0.8 || v > other[1] * 1.2)) {
      skipped.push(`age ${name}: ${a} vs ${otherText}`);
      continue;
    }
    (out[champ.id] ??= {}).age = v;
  }

  const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
  const lore = {
    note: 'Fan-compiled lore numbers (Riot publishes no official list); only values the sources agree on. See scripts/build-lore.ts.',
    sources: SOURCES,
    champions: sorted,
  };
  await writeFile(OUT, JSON.stringify(lore, null, 1) + '\n');
  const n = (k: 'height' | 'age') => Object.values(out).filter((v) => v[k] !== undefined).length;
  console.log(`lore.json: ${n('height')} heights, ${n('age')} ages`);
  for (const s of skipped) console.log(`skipped ${s}`);
}

await main();
