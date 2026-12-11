import { champions, items, meta } from '../data';
import { CLIMB } from '../game/scoring';
import { NameIndex, type Searchable } from '../game/search';
import type { Band } from '../game/types';
import type { ClosestOutcome, ClosestRound } from '../puzzles/closest';

const champIndex = new NameIndex(champions);
const itemIndex = new NameIndex(items);
const patch = meta.patch.split('.').slice(0, 2).join('.');

const BAND_TEXT: Record<Band, string> = {
  perfect: 'Telitalálat!',
  good: 'Nagyon közel!',
  ok: 'Elmegy.',
  bad: 'Mellé…',
};

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

const signed = (m: number) => (m >= 0 ? `+${m} m` : `−${-m} m`);

/** The question card over the right side of the stage. */
export class RoundCard {
  private readonly root = el('div', 'card');

  constructor(parent: HTMLElement) {
    this.root.hidden = true;
    parent.appendChild(this.root);
  }

  hide(): void {
    this.root.hidden = true;
  }

  /** Show a round and call `onAnswer` with the chosen champion/item id. */
  ask(round: ClosestRound, no: number, total: number, onAnswer: (id: string) => void): void {
    const t = round.template;
    const index: NameIndex<Searchable> = t.pool === 'champion' ? champIndex : itemIndex;
    const r = this.root;
    r.replaceChildren();
    r.hidden = false;

    const head = el('div', 'card-head');
    head.append(el('span', 'card-kind', `${no}/${total} · Legközelebb`), el('span', 'card-title', t.title));
    const q = el('p', 'card-q', t.question);
    const target = el('div', 'card-target', t.format(round.target));

    const box = el('div', 'card-input');
    const input = el('input');
    const listId = 'suggest-list';
    Object.assign(input, {
      type: 'text',
      autocomplete: 'off',
      spellcheck: false,
      placeholder: t.pool === 'champion' ? 'Champion neve…' : 'Item neve…',
    });
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', listId);
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-label', t.question);
    const list = el('ul', 'suggest');
    list.id = listId;
    list.setAttribute('role', 'listbox');
    box.append(input, list);

    const note = el('p', 'card-note',
      t.pool === 'item'
        ? `Csak a jelenlegi patch (${patch}) Summoner's Rift-es itemei számítanak.`
        : `A jelenlegi patch (${patch}) championjai és adatai számítanak.`);

    r.append(head, q, target, box, note);

    let hits: Searchable[] = [];
    let active = 0;
    let done = false;
    const render = () => {
      list.replaceChildren(
        ...hits.map((h, i) => {
          const li = el('li', i === active ? 'on' : '', h.name);
          li.id = `sg-${i}`;
          li.setAttribute('role', 'option');
          li.setAttribute('aria-selected', String(i === active));
          li.addEventListener('mousedown', (e) => {
            e.preventDefault();
            choose(h);
          });
          return li;
        }),
      );
      input.setAttribute('aria-expanded', String(hits.length > 0));
      if (hits.length) input.setAttribute('aria-activedescendant', `sg-${active}`);
      else input.removeAttribute('aria-activedescendant');
    };
    const choose = (h: Searchable) => {
      if (done) return;
      done = true;
      input.value = h.name;
      hits = [];
      render();
      input.disabled = true;
      onAnswer(h.id);
    };

    input.addEventListener('input', () => {
      hits = index.search(input.value);
      active = 0;
      render();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' && hits.length) {
        active = (active + 1) % hits.length;
        render();
        e.preventDefault();
      } else if (e.key === 'ArrowUp' && hits.length) {
        active = (active - 1 + hits.length) % hits.length;
        render();
        e.preventDefault();
      } else if (e.key === 'Enter') {
        const pick = hits[active] ?? index.exact(input.value);
        if (pick) choose(pick);
        e.preventDefault();
      } else if (e.key === 'Escape') {
        hits = [];
        render();
      }
    });
    input.focus();
  }

  /** Show how the answer did; `onNext` continues. */
  result(round: ClosestRound, out: ClosestOutcome, last: boolean, onNext: () => void): void {
    const t = round.template;
    const res = el('div', `card-result band-${out.band}`);
    const verdict = el('div', 'card-verdict');
    verdict.append(el('b', '', BAND_TEXT[out.band]), el('span', 'card-climb', signed(CLIMB[out.band])));

    const mine = el('p', 'card-line');
    mine.append(el('span', 'k', 'Te: '), `${out.name} – ${t.format(out.value)}`);
    res.append(verdict, mine);

    if (out.band !== 'perfect' || out.best.count > 1) {
      const more = out.best.count > out.best.names.length ? ` (+${out.best.count - out.best.names.length})` : '';
      const best = el('p', 'card-line');
      best.append(el('span', 'k', 'Legjobb: '), `${out.best.names.join(', ')}${more} – ${t.format(out.best.value)}`);
      res.append(best);
    }

    const next = el('button', 'card-next', last ? 'Eredmény →' : 'Következő kör →');
    next.addEventListener('click', onNext, { once: true });
    res.append(next);
    this.root.querySelector('.card-note')?.remove();
    this.root.append(res);
    next.focus();
  }

  /** Temporary summary until the real end screen exists. */
  summary(altitude: number, bands: readonly Band[], onAgain: () => void): void {
    const r = this.root;
    r.replaceChildren();
    r.hidden = false;
    const sq: Record<Band, string> = { perfect: '🟦', good: '🟨', ok: '🟫', bad: '⬛' };
    r.append(
      el('div', 'card-head', 'Vége'),
      el('div', 'card-target', `${new Intl.NumberFormat('hu-HU').format(altitude)} m`),
      el('p', 'card-q', bands.map((b) => sq[b]).join('')),
    );
    const again = el('button', 'card-next', 'Új játék');
    again.addEventListener('click', onAgain, { once: true });
    r.append(again);
    again.focus();
  }
}
