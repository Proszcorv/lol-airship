/**
 * Personal, browsable view of the data snapshot (dev only: `npm run db`).
 * Public: linked from the game so players can check an answer. UI text is English. Icons come from the Data
 * Dragon CDN, which is fine here because this page is not part of the game.
 */
import './db.css';
import { champions, items, lore, meta, type Champion, type Item } from '../data';
import { normalize } from '../game/search';
import { CATEGORY_BLOCK } from '../game/state';
import { canName, CATEGORIES, CLOSEST_TEMPLATES, scaleOf, valuesOf } from '../puzzles/templates';
import { el } from '../ui/dom';

const CDN = `https://ddragon.leagueoflegends.com/cdn/${meta.patch}/img`;
const num = new Intl.NumberFormat('en-US');
const dec = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
/** Fan-compiled lore numbers (scripts/build-lore.ts); undefined when unknown. */
/** Champions whose height comes from the official Arcane chart, not fans. */
const OFFICIAL_HEIGHT = new Set(lore.officialHeight ?? []);
const loreOf = (c: Champion) => lore.champions[c.id] ?? {};
const meters = (m: number) => (m < 3 ? `${num.format(Math.round(m * 100))}\u00a0cm` : `${dec.format(m)}\u00a0m`);
const years = (y: number) => `${num.format(y)}\u00a0years`;
const itemById = new Map(items.map((i) => [i.id, i]));
/** Reverse recipe: which items an item builds into. */
const buildsInto = new Map<string, Item[]>();
for (const it of items) for (const f of new Set(it.from)) buildsInto.set(f, [...(buildsInto.get(f) ?? []), it]);

const STAT_NAMES: Record<string, string> = {
  FlatPhysicalDamageMod: 'Attack Damage',
  FlatMagicDamageMod: 'Ability Power',
  FlatHPPoolMod: 'Health',
  FlatMPPoolMod: 'Mana',
  FlatArmorMod: 'Armor',
  FlatSpellBlockMod: 'Magic Resist',
  PercentAttackSpeedMod: 'Attack Speed',
  FlatCritChanceMod: 'Critical Strike Chance',
  PercentMovementSpeedMod: 'Move Speed',
  FlatMovementSpeedMod: 'Move Speed',
  PercentLifeStealMod: 'Life Steal',
  FlatHPRegenMod: 'Health Regen',
  PercentHPRegenMod: 'Health Regen',
  FlatMPRegenMod: 'Mana Regen',
};
const isPercent = (k: string) => k.startsWith('Percent') || k === 'FlatCritChanceMod';
const statText = (k: string, v: number) =>
  `${isPercent(k) ? `${dec.format(v * 100)}%` : dec.format(v)} ${STAT_NAMES[k] ?? k}`;
const itemStats = (i: Item) => Object.entries(i.stats).map(([k, v]) => statText(k, v));

// ------------------------------------------------------------------ columns

interface Column<T> {
  key: string;
  label: string;
  value: (r: T) => string | number;
  render?: (r: T) => Node | string;
  num?: boolean;
}

const icon = (src: string, alt: string) => {
  const img = el('img', 'ico');
  img.src = src;
  img.alt = alt;
  img.loading = 'lazy';
  return img;
};

const CHAMP_COLS: Column<Champion>[] = [
  {
    key: 'name', label: 'Name', value: (c) => c.name,
    render: (c) => {
      const d = el('div', 'namecell');
      d.append(icon(`${CDN}/champion/${c.id}.png`, ''), el('span', '', c.name));
      return d;
    },
  },
  { key: 'region', label: 'Region', value: (c) => c.region },
  { key: 'tags', label: 'Role', value: (c) => c.tags.join(', ') },
  { key: 'release', label: 'Release', value: (c) => c.releaseDate },
  { key: 'skins', label: 'Skins', value: (c) => c.skins, num: true },
  { key: 'height', label: 'Height', value: (c) => loreOf(c).height ?? -1, render: (c) => { const h = loreOf(c).height; return h === undefined ? '–' : meters(h); }, num: true },
  { key: 'age', label: 'Age', value: (c) => loreOf(c).age ?? -1, render: (c) => { const a = loreOf(c).age; return a === undefined ? '–' : years(a); }, num: true },
  { key: 'be', label: 'BE', value: (c) => c.blueEssence ?? 0, render: (c) => (c.blueEssence ? num.format(c.blueEssence) : '–'), num: true },
  { key: 'hp', label: 'HP', value: (c) => c.stats.hp, num: true },
  { key: 'armor', label: 'Armor', value: (c) => c.stats.armor, num: true },
  { key: 'mr', label: 'MR', value: (c) => c.stats.magicResist, num: true },
  { key: 'ad', label: 'AD', value: (c) => c.stats.attackDamage, num: true },
  { key: 'as', label: 'AS', value: (c) => c.stats.attackSpeed, render: (c) => dec.format(c.stats.attackSpeed), num: true },
  { key: 'range', label: 'Range', value: (c) => c.stats.attackRange, num: true },
  { key: 'ms', label: 'MS', value: (c) => c.stats.moveSpeed, num: true },
];

const ITEM_COLS: Column<Item>[] = [
  {
    key: 'name', label: 'Name', value: (i) => i.name,
    render: (i) => {
      const d = el('div', 'namecell');
      d.append(icon(`${CDN}/item/${i.id}.png`, ''), el('span', '', i.name));
      return d;
    },
  },
  { key: 'mode', label: 'Mode', value: (i) => i.mode },
  { key: 'gold', label: 'Cost', value: (i) => i.gold, render: (i) => num.format(i.gold), num: true },
  { key: 'base', label: 'Combine', value: (i) => i.goldBase, render: (i) => num.format(i.goldBase), num: true },
  { key: 'sell', label: 'Sell', value: (i) => i.sell, render: (i) => num.format(i.sell), num: true },
  { key: 'stats', label: 'Stats', value: (i) => itemStats(i).join(', '), render: (i) => itemStats(i).join(' · ') || '–' },
  { key: 'tags', label: 'Tags', value: (i) => i.tags.join(', '), render: (i) => i.tags.join(', ') },
];

// ------------------------------------------------------------------ state

type Tab = 'champions' | 'items' | 'questions';
const state = {
  tab: 'champions' as Tab,
  q: '',
  region: '',
  role: '',
  tag: '',
  mode: '',
  hideConsumables: true,
  sort: { champions: { key: 'name', dir: 1 }, items: { key: 'gold', dir: -1 }, questions: { key: '', dir: 1 } } as Record<Tab, { key: string; dir: number }>,
  selected: null as string | null,
};

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const table = $<HTMLTableElement>('table');
const tools = $<HTMLElement>('tools');
const detail = $<HTMLElement>('detail');

$('meta').textContent = `Patch ${meta.patch} · updated ${meta.fetchedAt} · ${champions.length} champions, ${items.length} items`;
$('sources').innerHTML = `Sources: <a href="https://developer.riotgames.com/docs/lol#data-dragon" target="_blank" rel="noreferrer">Riot Data Dragon</a> (stats, prices, skins),
  <a href="https://wiki.leagueoflegends.com/" target="_blank" rel="noreferrer">League of Legends Wiki</a> (release dates, BE/RP, skin data; CC BY-SA 3.0),
  <a href="https://universe.leagueoflegends.com/" target="_blank" rel="noreferrer">Riot Universe</a> (regions), community charts and the official Arcane account (height, age). Smog to Stars isn't endorsed by Riot Games.`;

const uniq = (xs: string[]) => [...new Set(xs)].sort((a, b) => a.localeCompare(b, 'en'));

function select(label: string, options: string[], value: string, onChange: (v: string) => void): HTMLElement {
  const wrap = el('label', 'field');
  const s = el('select');
  s.append(new Option('all', ''), ...options.map((o) => new Option(o, o)));
  s.value = value;
  s.addEventListener('change', () => onChange(s.value));
  wrap.append(el('span', '', label), s);
  return wrap;
}

function renderTools(): void {
  if (state.tab === 'questions') {
    tools.replaceChildren(el('p', 'hint',
      `${CATEGORIES.length} categories, ${CLOSEST_TEMPLATES.length} question types. Every question of a daily flight (${CATEGORY_BLOCK} rounds) comes from a different category; "Name it" and "How much?" rounds take turns.`));
    return;
  }
  const search = el('input', 'search');
  search.type = 'search';
  search.placeholder = state.tab === 'champions' ? 'Search by name or title…' : 'Search by name…';
  search.value = state.q;
  search.addEventListener('input', () => {
    state.q = search.value;
    renderTable();
  });
  const parts: HTMLElement[] = [search];
  if (state.tab === 'champions') {
    parts.push(
      select('Region', uniq(champions.map((c) => c.region)), state.region, (v) => { state.region = v; renderTable(); }),
      select('Role', uniq(champions.flatMap((c) => c.tags)), state.role, (v) => { state.role = v; renderTable(); }),
    );
  } else {
    const cb = el('label', 'field check');
    const box = el('input');
    box.type = 'checkbox';
    box.checked = state.hideConsumables;
    box.addEventListener('change', () => { state.hideConsumables = box.checked; renderTable(); });
    cb.append(box, el('span', '', 'Hide consumables'));
    parts.push(select('Mode', ['SR', 'ARAM', 'Arena'], state.mode, (v) => { state.mode = v; renderTable(); }));
    parts.push(select('Tag', uniq(items.flatMap((i) => i.tags)), state.tag, (v) => { state.tag = v; renderTable(); }), cb);
  }
  parts.push(el('span', 'count', ''));
  tools.replaceChildren(...parts);
}

function rows(): (Champion | Item)[] {
  const q = normalize(state.q);
  if (state.tab === 'champions') {
    return champions.filter((c) =>
      (!q || normalize(c.name).includes(q) || normalize(c.title).includes(q)) &&
      (!state.region || c.region === state.region) &&
      (!state.role || c.tags.includes(state.role)));
  }
  return items.filter((i) =>
    (!q || normalize(i.name).includes(q)) &&
    (!state.tag || i.tags.includes(state.tag)) &&
    (!state.mode || i.mode === state.mode) &&
    (!state.hideConsumables || !i.consumable));
}

/** The question catalogue: every category and template, with a sample question. */
function renderQuestions(): void {
  const head = el('tr');
  for (const h of ['Category', 'Rounds', '"Name it" question', '"How much?" example', 'Subjects', 'Scoring scale', 'Note']) head.append(el('th', '', h));
  const thead = el('thead');
  thead.append(head);
  const tbody = el('tbody');
  for (const cat of CATEGORIES) {
    for (const t of CLOSEST_TEMPLATES.filter((x) => x.category === cat)) {
      const subjects = valuesOf(t, true);
      const sample = subjects[Math.floor(subjects.length / 2)];
      const tr = el('tr');
      const scale = t.scaleFor ? `grows with the answer (${dec.format(scaleOf(t, sample.value))} ${t.unit} at ${t.format(sample.value)})` : `${dec.format(t.scale)} ${t.unit}`;
      for (const cell of [
        cat,
        canName(t) ? 'Name it + How much?' : 'How much? only',
        canName(t) ? t.question : '–',
        `${t.ask(sample.name)} → ${t.format(sample.value)}`,
        num.format(subjects.length),
        scale,
        t.note ?? '',
      ]) tr.append(el('td', '', cell));
      tbody.append(tr);
    }
  }
  table.replaceChildren(thead, tbody);
  detail.hidden = true;
}

function renderTable(): void {
  if (state.tab === 'questions') return renderQuestions();
  const cols = (state.tab === 'champions' ? CHAMP_COLS : ITEM_COLS) as Column<Champion | Item>[];
  const sort = state.sort[state.tab];
  const col = cols.find((c) => c.key === sort.key) ?? cols[0];
  const list = rows().sort((a, b) => {
    const va = col.value(a);
    const vb = col.value(b);
    const d = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'en');
    return d * sort.dir || a.name.localeCompare(b.name, 'en');
  });

  const head = el('tr');
  for (const c of cols) {
    const th = el('th', c.num ? 'num' : '');
    const btn = el('button', '', c.label + (c.key === sort.key ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''));
    btn.addEventListener('click', () => {
      state.sort[state.tab] = { key: c.key, dir: c.key === sort.key ? -sort.dir : c.num ? -1 : 1 };
      renderTable();
    });
    th.setAttribute('aria-sort', c.key === sort.key ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none');
    th.append(btn);
    head.append(th);
  }
  const thead = el('thead');
  thead.append(head);
  const tbody = el('tbody');
  for (const r of list) {
    const tr = el('tr', r.id === state.selected ? 'sel' : '');
    tr.tabIndex = 0;
    for (const c of cols) {
      const td = el('td', c.num ? 'num' : '');
      const v = c.render ? c.render(r) : c.value(r);
      td.append(typeof v === 'number' ? num.format(v) : v);
      tr.append(td);
    }
    const open = () => {
      state.selected = r.id;
      tbody.querySelector('.sel')?.classList.remove('sel');
      tr.classList.add('sel');
      showDetail(r);
    };
    tr.addEventListener('click', open);
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
    tbody.append(tr);
  }
  table.replaceChildren(thead, tbody);
  const count = tools.querySelector('.count');
  if (count) count.textContent = `${list.length} results`;
}

// ------------------------------------------------------------------ detail

function dl(pairs: [string, string | Node][]): HTMLElement {
  const d = el('dl');
  for (const [k, v] of pairs) {
    const dd = el('dd');
    dd.append(v);
    d.append(el('dt', '', k), dd);
  }
  return d;
}

function chip(i: Item): HTMLElement {
  const b = el('button', 'chip');
  b.append(icon(`${CDN}/item/${i.id}.png`, ''), el('span', '', `${i.name} · ${num.format(i.gold)}`));
  b.addEventListener('click', () => {
    state.selected = i.id;
    showDetail(i);
    renderTable();
  });
  return b;
}

function showDetail(r: Champion | Item): void {
  detail.hidden = false;
  const close = el('button', 'close', '×');
  close.setAttribute('aria-label', 'Close');
  close.addEventListener('click', () => {
    detail.hidden = true;
    state.selected = null;
    renderTable();
  });

  if ('stats' in r && 'region' in r) {
    const c = r;
    const s = c.stats;
    const head = el('div', 'dhead');
    const big = icon(`${CDN}/champion/${c.id}.png`, c.name);
    big.className = 'big';
    const t = el('div');
    t.append(el('h2', '', c.name), el('p', 'sub', c.title));
    head.append(big, t);
    const splash = icon(`https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${c.id}_0.jpg`, '');
    splash.className = 'splash';
    detail.replaceChildren(close, splash, head, dl([
      ['Region', c.region],
      ['Role', c.tags.join(', ')],
      ['Resource', c.resource || '–'],
      ['Release', c.releaseDate],
      ['Skins', `${c.skins} (chromas not counted)`],
      ['Height', loreOf(c).height !== undefined ? `${meters(loreOf(c).height!)} (${OFFICIAL_HEIGHT.has(c.id) ? 'official' : 'fan estimate'})` : '–'],
      ['Age', loreOf(c).age !== undefined ? `${years(loreOf(c).age!)} (fan estimate)` : (lore.excluded?.[c.id]?.age ? `– (left out: ${lore.excluded[c.id].age})` : '–')],
      ...(c.notes ? c.notes.map((n): [string, string] => ['Note', n]) : []),
      ['Price', c.blueEssence ? `${num.format(c.blueEssence)} BE · ${num.format(c.rp ?? 0)} RP` : '–'],
    ]), el('h3', '', 'Base stats (level 1)'), dl([
      ['HP', `${num.format(s.hp)} (+${dec.format(s.hpPerLevel)}/level)`],
      ['Mana', num.format(s.mana)],
      ['Armor', dec.format(s.armor)],
      ['Magic Resist', dec.format(s.magicResist)],
      ['Attack Damage', dec.format(s.attackDamage)],
      ['Attack Speed', dec.format(s.attackSpeed)],
      ['Attack Range', num.format(s.attackRange)],
      ['Move Speed', num.format(s.moveSpeed)],
    ]));
  } else {
    const i = r as Item;
    const head = el('div', 'dhead');
    const big = icon(`${CDN}/item/${i.id}.png`, i.name);
    big.className = 'big';
    const t = el('div');
    t.append(el('h2', '', i.name), el('p', 'sub', `${num.format(i.gold)} gold`));
    head.append(big, t);
    const parts: Node[] = [close, head, dl([
      ['Total cost', `${num.format(i.gold)} gold`],
      ['Combine cost', `${num.format(i.goldBase)} gold`],
      ['Sells for', `${num.format(i.sell)} gold`],
      ['Mode', i.mode === 'SR' ? "Summoner's Rift" : i.mode],
      ['Tags', i.tags.join(', ') || '–'],
      ['Consumable', i.consumable ? 'yes' : 'no'],
    ])];
    const st = itemStats(i);
    if (st.length) {
      const ul = el('ul', 'stats');
      ul.append(...st.map((x) => el('li', '', x)));
      parts.push(el('h3', '', 'Statok'), ul);
    }
    const from = i.from.map((f) => itemById.get(f)).filter((x): x is Item => !!x);
    if (from.length) {
      const sum = from.reduce((a, b) => a + b.gold, 0);
      const box = el('div', 'chips');
      box.append(...from.map(chip));
      parts.push(el('h3', '', 'Recipe'), box, el('p', 'note', `${from.map((f) => num.format(f.gold)).join(' + ')} + ${num.format(i.goldBase)} combine = ${num.format(sum + i.goldBase)} gold`));
    }
    const into = buildsInto.get(i.id) ?? [];
    if (into.length) {
      const box = el('div', 'chips');
      box.append(...into.sort((a, b) => a.gold - b.gold).map(chip));
      parts.push(el('h3', '', 'Builds into'), box);
    }
    detail.replaceChildren(...parts);
  }
  detail.scrollTop = 0;
}

// ------------------------------------------------------------------ tabs

document.querySelectorAll<HTMLButtonElement>('.tabs [role=tab]').forEach((b) => {
  b.addEventListener('click', () => {
    state.tab = b.dataset.tab as Tab;
    state.q = '';
    state.selected = null;
    detail.hidden = true;
    document.querySelectorAll('.tabs [role=tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    renderTools();
    renderTable();
  });
});

renderTools();
renderTable();
