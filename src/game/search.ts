/** Lowercase, accents and punctuation stripped: "Kai'Sa" → "kaisa", "Nunu & Willump" → "nunuwillump". */
export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export interface Searchable {
  id: string;
  name: string;
}

interface Indexed<T> {
  entry: T;
  full: string;
  words: string[];
}

/** Prefix search over names, accent- and case-insensitive. */
export class NameIndex<T extends Searchable> {
  private readonly rows: Indexed<T>[];

  constructor(entries: readonly T[]) {
    this.rows = entries.map((entry) => ({
      entry,
      full: normalize(entry.name),
      words: entry.name.split(/[\s'.&,-]+/).map(normalize).filter(Boolean),
    }));
  }

  /**
   * Whole-name prefix matches first, then matches at the start of a later
   * word ("edge" finds "Infinity Edge"), each group alphabetical.
   */
  search(query: string, exclude: ReadonlySet<string> = new Set(), limit = 8): T[] {
    const q = normalize(query);
    if (!q) return [];
    const head: T[] = [];
    const rest: T[] = [];
    for (const r of this.rows) {
      if (exclude.has(r.entry.id)) continue;
      if (r.full.startsWith(q)) head.push(r.entry);
      else if (r.words.some((w) => w.startsWith(q)) || (q.length >= 4 && r.full.includes(q))) rest.push(r.entry);
    }
    const byName = (a: T, b: T) => a.name.localeCompare(b.name, 'en');
    return [...head.sort(byName), ...rest.sort(byName)].slice(0, limit);
  }

  /** The entry whose name is exactly `query` (ignoring case and accents). */
  exact(query: string): T | undefined {
    const q = normalize(query);
    return this.rows.find((r) => r.full === q)?.entry;
  }
}
