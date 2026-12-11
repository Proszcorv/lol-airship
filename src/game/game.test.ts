import { describe, expect, it } from 'vitest';
import { champions, items } from '../data';
import { evaluateClosest, hasPerfect, makeClosestRound } from '../puzzles/closest';
import { CLOSEST_TEMPLATES } from '../puzzles/templates';
import { mulberry32 } from '../render/random';
import { bandFor } from './scoring';
import { NameIndex, normalize } from './search';
import { Game, makeRounds } from './state';

describe('normalize', () => {
  it('ignores case, accents and punctuation', () => {
    expect(normalize("Kai'Sa")).toBe('kaisa');
    expect(normalize('Nunu & Willump')).toBe('nunuwillump');
    expect(normalize('ÁRVÍZtűrő')).toBe('arvizturo');
  });
});

describe('NameIndex', () => {
  const champs = new NameIndex(champions);
  const its = new NameIndex(items);

  it('finds by prefix, accent- and case-insensitive', () => {
    expect(champs.search('kais')[0].name).toBe("Kai'Sa");
    expect(champs.search('KAÍ')[0].name).toBe("Kai'Sa");
  });

  it('ranks whole-name prefixes before later words', () => {
    const r = its.search('edge').map((i) => i.name);
    expect(r).toContain('Infinity Edge');
    expect(r).toContain('Edge of Night');
    expect(r.indexOf('Edge of Night')).toBeLessThan(r.indexOf('Infinity Edge'));
  });

  it('leaves out excluded ids and finds exact names', () => {
    const ahri = champs.exact('ahri')!;
    expect(ahri.name).toBe('Ahri');
    expect(champs.search('ahri', new Set([ahri.id]))).toHaveLength(0);
  });
});

describe('bandFor', () => {
  it('maps relative deviation to bands', () => {
    expect(bandFor('closest', 0, 200)).toBe('perfect');
    expect(bandFor('closest', -100, 200)).toBe('good');
    expect(bandFor('closest', 300, 200)).toBe('ok');
    expect(bandFor('closest', 301, 200)).toBe('bad');
  });
});

describe('closest rounds', () => {
  it('always has a perfect answer, for every template', () => {
    for (const t of CLOSEST_TEMPLATES) {
      const rng = mulberry32(7);
      for (let i = 0; i < 50; i++) expect(hasPerfect(makeClosestRound(t, rng)), t.id).toBe(true);
    }
  });

  it('scores an answer and lists the best ones', () => {
    const t = CLOSEST_TEMPLATES.find((x) => x.id === 'item-gold')!;
    const round = { kind: 'closest' as const, template: t, target: 3500 };
    const ie = items.find((i) => i.name === 'Infinity Edge')!;
    const out = evaluateClosest(round, ie.id);
    expect(out.band).toBe('perfect');
    expect(out.best.names[0]).toBe('Infinity Edge');
    const boots = items.find((i) => i.name === 'Boots')!;
    expect(evaluateClosest(round, boots.id).band).toBe('bad');
  });

  it('is deterministic for a seed and avoids repeats in a row', () => {
    const a = makeRounds(mulberry32(42)).map((r) => `${r.template.id}:${r.target}`);
    const b = makeRounds(mulberry32(42)).map((r) => `${r.template.id}:${r.target}`);
    expect(a).toEqual(b);
    expect(a).toHaveLength(7);
    for (let i = 1; i < a.length; i++) expect(a[i].split(':')[0]).not.toBe(a[i - 1].split(':')[0]);
  });
});

describe('Game', () => {
  it('climbs on good answers and never drops below 0', () => {
    const g = new Game(mulberry32(1));
    const r = g.current;
    const best = evaluateClosest(r, champions[0].id).best.names[0];
    const pool = r.template.pool === 'champion' ? champions : items;
    g.answer(pool.find((e) => e.name === best)!.id);
    expect(g.altitude).toBe(320);
    expect(() => g.answer(pool[0].id)).toThrow();
    g.next();
    expect(g.index).toBe(1);
  });
});
