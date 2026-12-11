import { champions, items, meta } from '../data';
import { comboMultiplier } from '../game/scoring';
import type { Scored } from '../game/state';
import { NameIndex, type Searchable } from '../game/search';
import type { Band } from '../game/types';
import type { Answer, Round } from '../puzzles/rounds';
import { itemLabel } from '../puzzles/templates';
import { el } from './dom';

const champIndex = new NameIndex(champions);
// mode items show their mode ("Sword of Blossoming Dawn (ARAM)"); search still matches the name
const itemIndex = new NameIndex(items.map((i) => ({ id: i.id, name: itemLabel(i) })));
const patch = meta.patch.split('.').slice(0, 2).join('.');

const BAND_TEXT: Record<Band, string> = {
  perfect: 'BULLSEYE! Exact!',
  great: 'So close!',
  good: 'Nice!',
  ok: 'Not bad.',
  bad: 'Off…',
  miss: 'Way off!',
};

const signed = (m: number) => (m >= 0 ? `+${m} m` : `−${-m} m`);

/** Digits only, so "3 500", "3.500" and "3500 gold" all read as 3500. */
export function parseNumber(s: string): number | null {
  const digits = s.replace(/[^0-9]/g, '');
  return digits ? Number(digits) : null;
}

/**
 * A brass pressure gauge that counts down the time left: the needle swings
 * from the left stop to the red zone on the right.
 */
class Gauge {
  readonly root = el('div', 'gauge');
  private readonly needle: SVGLineElement;
  private readonly secs = el('span', 'gauge-secs');
  private raf = 0;

  constructor() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 14');
    svg.innerHTML = `
      <path d="M2 13 A10 10 0 0 1 22 13" fill="#0f0d0a" stroke="#8a6420" stroke-width="2"/>
      <path d="M18.6 6.4 A10 10 0 0 1 22 13" fill="none" stroke="#c0392b" stroke-width="2"/>
      <circle cx="12" cy="13" r="1.6" fill="#d7a64a"/>`;
    this.needle = document.createElementNS(ns, 'line');
    for (const [k, v] of Object.entries({ x1: '12', y1: '13', x2: '12', y2: '5', stroke: '#f3ead6', 'stroke-width': '1.4' })) {
      this.needle.setAttribute(k, v);
    }
    svg.appendChild(this.needle);
    this.root.append(svg, this.secs);
    this.root.setAttribute('role', 'timer');
  }

  start(seconds: number, onEnd: () => void): void {
    const t0 = performance.now();
    let lastShown = -1;
    const tick = (now: number) => {
      const left = Math.max(0, seconds - (now - t0) / 1000);
      const k = 1 - left / seconds;
      this.needle.setAttribute('transform', `rotate(${-90 + 180 * k} 12 13)`);
      const s = Math.ceil(left);
      if (s !== lastShown) {
        lastShown = s;
        this.secs.textContent = String(s);
        this.root.classList.toggle('low', left <= 3);
        this.root.setAttribute('aria-label', `${s} seconds left`);
      }
      if (left <= 0) {
        this.raf = 0;
        onEnd();
      } else {
        this.raf = requestAnimationFrame(tick);
      }
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
}

/** The question card over the right side of the stage. */
export class RoundCard {
  readonly root = el('div', 'card');
  private gauge: Gauge | null = null;
  /** Endless: one line about the previous answer, kept above the next question. */
  private recap: HTMLElement | null = null;

  constructor(parent: HTMLElement) {
    this.root.hidden = true;
    parent.appendChild(this.root);
  }

  hide(): void {
    this.gauge?.stop();
    this.root.hidden = true;
    this.recap = null;
  }

  /** Endless: remember how the last answer did, to show above the next question. */
  setRecap(round: Round, out: Scored): void {
    const t = round.template;
    const right = round.kind === 'guess'
      ? `: ${t.format(out.best.value)}`
      : `Best: ${out.best.names.slice(0, 2).join(', ')} – ${t.format(out.best.value)}`;
    const mine = out.mine ? `You: ${out.mine.name ? ` – ` : ''}${t.format(out.mine.value)}` : 'No answer';
    const p = el('p', `card-recap band-${out.band}`);
    p.append(el('b', '', ` ${signed(out.climb)}`), el('span', '', `  ${right} · ${mine}`));
    this.recap = p;
  }

  /**
   * Show a round. `onAnswer` gets the answer, or null when the time runs out;
   * `seconds` is the time limit (null: no limit).
   */
  ask(round: Round, label: string, seconds: number | null, onAnswer: (a: Answer) => void): void {
    const t = round.template;
    const r = this.root;
    this.gauge?.stop();
    r.replaceChildren();
    r.hidden = false;

    let done = false;
    const finish = (a: Answer) => {
      if (done) return;
      done = true;
      this.gauge?.stop();
      input.disabled = true;
      onAnswer(a);
    };

    const head = el('div', 'card-head');
    head.append(el('span', 'card-kind', `${label} · ${round.kind === 'name' ? 'Name it' : 'How much?'}`), el('span', 'card-title', t.title));

    const box = el('div', 'card-input');
    const input = el('input');
    input.autocomplete = 'off';
    input.spellcheck = false;
    box.append(input);

    if (round.kind === 'name') {
      r.append(head, el('p', 'card-q', t.question), el('div', 'card-target', t.format(round.target)), box);
      this.nameInput(round.template.pool === 'champion' ? champIndex : itemIndex, input, box, t.question, (id) => finish({ id }));
      input.placeholder = t.pool === 'champion' ? 'Champion name…' : 'Item name…';
    } else {
      r.append(head, el('div', 'card-target subject', round.subject.name), el('p', 'card-q', t.ask(round.subject.name)), box);
      input.inputMode = 'numeric';
      input.placeholder = 'Type a number…';
      input.setAttribute('aria-label', t.ask(round.subject.name));
      if (t.unit) box.append(el('span', 'card-unit', t.unit));
      box.classList.add('number');
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const v = parseNumber(input.value);
        if (v !== null) finish({ value: v });
      });
    }

    if (this.recap) r.prepend(this.recap);
    r.append(el('p', 'card-note',
      t.note ?? (t.pool === 'item'
        ? `Summoner's Rift, ARAM and Arena items of patch ${patch} count.`
        : `Champions and stats as of patch ${patch}.`)));

    if (seconds !== null) {
      this.gauge = new Gauge();
      head.prepend(this.gauge.root);
      this.gauge.start(seconds, () => finish(null));
    }
    input.focus();
  }

  /** Autocomplete over champion or item names. */
  private nameInput(index: NameIndex<Searchable>, input: HTMLInputElement, box: HTMLElement, label: string, choose: (id: string) => void): void {
    const list = el('ul', 'suggest');
    list.id = 'suggest-list';
    list.setAttribute('role', 'listbox');
    box.append(list);
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', list.id);
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-label', label);

    let hits: Searchable[] = [];
    let active = 0;
    const pick = (h: Searchable) => {
      input.value = h.name;
      hits = [];
      render();
      choose(h.id);
    };
    const render = () => {
      list.replaceChildren(
        ...hits.map((h, i) => {
          const li = el('li', i === active ? 'on' : '', h.name);
          li.id = `sg-${i}`;
          li.setAttribute('role', 'option');
          li.setAttribute('aria-selected', String(i === active));
          li.addEventListener('mousedown', (e) => {
            e.preventDefault();
            pick(h);
          });
          return li;
        }),
      );
      input.setAttribute('aria-expanded', String(hits.length > 0));
      if (hits.length) input.setAttribute('aria-activedescendant', `sg-${active}`);
      else input.removeAttribute('aria-activedescendant');
    };

    input.addEventListener('input', () => {
      hits = index.search(input.value);
      active = 0;
      render();
    });
    input.addEventListener('keydown', (e) => {
      if (input.disabled) return;
      if (e.key === 'ArrowDown' && hits.length) {
        active = (active + 1) % hits.length;
        render();
        e.preventDefault();
      } else if (e.key === 'ArrowUp' && hits.length) {
        active = (active - 1 + hits.length) % hits.length;
        render();
        e.preventDefault();
      } else if (e.key === 'Enter') {
        const h = hits[active] ?? index.exact(input.value);
        if (h) pick(h);
        e.preventDefault();
      } else if (e.key === 'Escape') {
        hits = [];
        render();
      }
    });
  }

  /** Show how the answer did; `onNext` continues. */
  result(round: Round, out: Scored, nextLabel: string, onNext: () => void): void {
    const t = round.template;
    this.root.querySelector('.suggest')?.replaceChildren();
    const res = el('div', `card-result band-${out.band}`);
    const verdict = el('div', 'card-verdict');
    verdict.append(el('b', '', out.mine ? BAND_TEXT[out.band] : "Time's up!"), el('span', 'card-climb', signed(out.climb)));
    res.append(verdict);
    if (out.combo > 1) res.append(el('p', 'card-combo', `Combo ×${out.combo} · climb ×${comboMultiplier(out.combo)}`));

    const line = (k: string, v: string) => {
      const p = el('p', 'card-line');
      p.append(el('span', 'k', k), v);
      res.append(p);
    };
    if (out.mine) line('You: ', `${out.mine.name ? `${out.mine.name} – ` : ''}${t.format(out.mine.value)}`);

    if (round.kind === 'guess') {
      line('Answer: ', t.format(out.best.value));
    } else if (out.band !== 'perfect' || out.best.count > 1) {
      const more = out.best.count > out.best.names.length ? ` (+${out.best.count - out.best.names.length})` : '';
      line('Best: ', `${out.best.names.join(', ')}${more} – ${t.format(out.best.value)}`);
    }

    const next = el('button', 'btn card-next', nextLabel);
    next.addEventListener('click', onNext, { once: true });
    res.append(next);
    this.root.querySelector('.card-note')?.remove();
    this.root.append(res);
    next.focus();
  }
}
