import { describe, expect, it } from 'vitest';
import { champions, items } from '../data';
import { evaluate, hasPerfect, makeGuessRound, makeNameRound, type GuessRound, type NameRound } from '../puzzles/rounds';
import { canName, CLOSEST_TEMPLATES, valuesOf, type NameableTemplate } from '../puzzles/templates';
import { mulberry32 } from '../render/random';
import { bandFor, climbFor, CLIMB, nextCombo } from './scoring';
import { NameIndex, normalize } from './search';
import { CATEGORY_BLOCK, DAILY_ROUNDS, ENDLESS_START, Game, RoundSource, SINK, sinkRate } from './state';

const tpl = (id: string) => CLOSEST_TEMPLATES.find((t) => t.id === id)!;
const nameable = (id: string) => tpl(id) as NameableTemplate;
const item = (name: string) => items.find((i) => i.name === name)!;

describe('skin, skin line and region templates', () => {
  it('are guess-only and have plenty of sensible subjects', () => {
    for (const id of ['skin-year', 'skin-cost', 'skin-line', 'region-size']) {
      const t = tpl(id);
      expect(canName(t), id).toBe(false);
      expect(valuesOf(t).length, id).toBeGreaterThanOrEqual(10);
    }
  });

  it('use real data', () => {
    const v = (id: string, name: string) => valuesOf(tpl(id)).find((s) => s.name === name)?.value;
    expect(v('skin-year', 'Dynasty Ahri')).toBe(2011);
    // price tiers are evened out: 1350 RP is no longer the answer to most questions
    const tiers = new Map<number, number>();
    for (const s of valuesOf(tpl('skin-cost'))) tiers.set(s.value, (tiers.get(s.value) ?? 0) + 1);
    expect(tiers.get(1350)).toBe(tiers.get(975));
    expect(tiers.size).toBeGreaterThanOrEqual(5);
    expect(v('skin-line', 'Star Guardian')).toBeGreaterThan(10);
    expect(v('skin-line', 'Legacy')).toBeUndefined();
    expect(v('region-size', 'Ionia')).toBeGreaterThan(15);
    expect(v('lore-height', 'Jinx')).toBe(160);
    expect(v('lore-height', 'Galio')).toBeUndefined();
    expect(v('lore-giant', 'Galio')).toBe(49);
    expect(v('lore-age', 'Annie')).toBe(9);
    expect(v('lore-height', 'Mel')).toBe(172); // official Arcane height
    expect(v('lore-age', 'Leona')).toBeUndefined(); // Aspect host: left out
    expect(v('lore-age', 'Nasus')).toBeGreaterThan(3000);
  });

  it('are never picked for name rounds', () => {
    const src = new RoundSource(mulberry32(5));
    for (let i = 0; i < 60; i += 2) expect(canName(src.get(i).template)).toBe(true);
  });
});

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
    expect(r.indexOf('Edge of Night')).toBeLessThan(r.indexOf('Infinity Edge'));
  });

  it('leaves out excluded ids and finds exact names', () => {
    const ahri = champs.exact('ahri')!;
    expect(ahri.name).toBe('Ahri');
    expect(champs.search('ahri', new Set([ahri.id]))).toHaveLength(0);
  });
});

describe('bandFor', () => {
  it('maps relative deviation to six bands', () => {
    expect(bandFor('name', 0, 200)).toBe('perfect');
    expect(bandFor('name', 1, 200)).toBe('great');
    expect(bandFor('name', 20, 200)).toBe('great');
    expect(bandFor('name', -200, 200)).toBe('good');
    expect(bandFor('name', 500, 200)).toBe('ok');
    expect(bandFor('name', 1000, 200)).toBe('bad');
    expect(bandFor('name', 1001, 200)).toBe('miss');
  });

  it('is more lenient for guessing a number', () => {
    expect(bandFor('guess', 60, 200)).toBe('great');
    expect(bandFor('name', 60, 200)).toBe('good');
  });

  it('keeps perfect for the exact value only', () => {
    expect(bandFor('guess', 0, 2)).toBe('perfect');
    expect(bandFor('guess', 1, 4)).toBe('great');
    expect(bandFor('guess', -2, 200)).toBe('great');
  });
});

describe('endless sinking', () => {
  it('speeds up with every answer, up to a cap', () => {
    expect(sinkRate(0)).toBe(SINK.start);
    expect(sinkRate(10)).toBeGreaterThan(sinkRate(5));
    expect(sinkRate(1000)).toBe(SINK.max);
  });

  it('drains altitude down to the bottom', () => {
    const g = new Game(mulberry32(1), { total: Infinity, startAltitude: 100 });
    expect(g.drain(60)).toBe(false);
    expect(g.altitude).toBe(40);
    expect(g.drain(60)).toBe(true);
    expect(g.altitude).toBe(0);
  });
});

describe('combo', () => {
  it('builds on perfect/great/good answers and breaks on anything worse', () => {
    let c = 0;
    c = nextCombo(c, 'perfect');
    c = nextCombo(c, 'great');
    c = nextCombo(c, 'good');
    expect(c).toBe(3);
    expect(nextCombo(c, 'ok')).toBe(0);
  });

  it('multiplies climbs only, up to ×2', () => {
    expect(climbFor('perfect', 1)).toBe(CLIMB.perfect);
    expect(climbFor('perfect', 3)).toBe(Math.round(CLIMB.perfect * 1.5));
    expect(climbFor('good', 10)).toBe(CLIMB.good * 2);
    expect(climbFor('miss', 5)).toBe(CLIMB.miss);
  });
});

describe('name rounds', () => {
  it('always have a perfect answer, for every nameable template', () => {
    for (const t of CLOSEST_TEMPLATES.filter(canName)) {
      const rng = mulberry32(7);
      for (let i = 0; i < 50; i++) expect(hasPerfect(makeNameRound(t, rng)), t.id).toBe(true);
    }
  });

  it('score an answer and list the best ones', () => {
    const round: NameRound = { kind: 'name', template: nameable('item-gold'), target: 3500 };
    const out = evaluate(round, { id: item('Infinity Edge').id });
    expect(out.band).toBe('perfect');
    expect(out.best.names[0]).toBe('Infinity Edge');
    expect(evaluate(round, { id: item('Boots').id }).band).toBe('miss');
    expect(evaluate(round, null)).toMatchObject({ band: 'miss', mine: null });
  });
});

describe('guess rounds', () => {
  it('score a typed number against the real value', () => {
    const ie = item('Infinity Edge');
    const round: GuessRound = { kind: 'guess', template: tpl('item-gold'), subject: { id: ie.id, name: ie.name, value: ie.gold } };
    expect(evaluate(round, { value: 3500 }).band).toBe('perfect');
    expect(evaluate(round, { value: 3450 }).band).toBe('great');
    expect(evaluate(round, { value: 3300 }).band).toBe('good');
    expect(evaluate(round, { value: 3000 }).band).toBe('ok');
    expect(evaluate(round, { value: 1000 }).band).toBe('miss');
    expect(evaluate(round, null).band).toBe('miss');
  });

  it('do not ask about the same subject twice', () => {
    const t = tpl('champ-range');
    const avoid = new Set(champions.slice(1).map((c) => c.id));
    expect(makeGuessRound(t, mulberry32(1), avoid).subject.id).toBe(champions[0].id);
  });
});

describe('RoundSource', () => {
  const sig = (seed: number) => {
    const s = new RoundSource(mulberry32(seed));
    return Array.from({ length: DAILY_ROUNDS }, (_, i) => {
      const r = s.get(i);
      return `${r.kind}:${r.template.id}:${r.kind === 'name' ? r.target : r.subject.id}`;
    });
  };

  it('is deterministic for a seed', () => {
    expect(sig(42)).toEqual(sig(42));
    expect(sig(42)).not.toEqual(sig(43));
  });

  it('alternates name and guess rounds without repeating a template in a row', () => {
    const a = sig(42);
    a.forEach((s, i) => expect(s.split(':')[0]).toBe(i % 2 ? 'guess' : 'name'));
    for (let i = 1; i < a.length; i++) expect(a[i].split(':')[1]).not.toBe(a[i - 1].split(':')[1]);
  });
});

describe('Game', () => {
  it('daily: climbs, ends after the last round, never below 0', () => {
    const g = new Game(mulberry32(1), { total: DAILY_ROUNDS });
    g.answer(null);
    expect(g.altitude).toBe(0);
    expect(() => g.answer(null)).toThrow();
    for (let i = 1; i < DAILY_ROUNDS; i++) {
      g.next();
      g.answer(null);
    }
    expect(g.done).toBe(true);
    expect(g.bands).toHaveLength(DAILY_ROUNDS);
  });

  it('endless: ends when the ship falls back into the sewer', () => {
    const g = new Game(mulberry32(1), { total: Infinity, startAltitude: ENDLESS_START });
    let n = 0;
    while (!g.done) {
      g.answer(null);
      g.next();
      n++;
    }
    expect(n).toBe(Math.ceil(ENDLESS_START / -CLIMB.miss));
  });
});

describe('categories', () => {
  it('a daily never repeats a category, and move speed is never a name round', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const src = new RoundSource(mulberry32(seed));
      const rounds = Array.from({ length: CATEGORY_BLOCK }, (_, i) => src.get(i));
      const cats = rounds.map((r) => r.template.category);
      expect(new Set(cats).size, cats.join()).toBe(CATEGORY_BLOCK);
      for (const r of rounds) if (r.kind === 'name') expect(r.template.id).not.toBe('champ-ms');
    }
  });

  it('item stats count a missing stat as 0', () => {
    const armor = valuesOf(tpl('item-armor'));
    expect(armor.find((s) => s.name === 'Thornmail')?.value).toBeGreaterThan(0);
    expect(armor.find((s) => s.name === 'Infinity Edge')?.value).toBe(0);
    expect(valuesOf(tpl('item-armor'), true).every((s) => s.value > 0)).toBe(true);
  });
});
