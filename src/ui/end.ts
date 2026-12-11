import { msUntilNextDay } from '../game/daily';
import { rankFor, shareText, SQUARE } from '../game/rank';
import type { Stats } from '../game/storage';
import type { Band } from '../game/types';
import { el } from './dom';

const num = new Intl.NumberFormat('hu-HU');

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // older browsers / insecure context: fall back to a hidden textarea
    const ta = el('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

const hms = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':');
};

/**
 * The result row drawn with CSS squares (emoji look washed out in the game
 * font); the copied text uses the emoji from `SQUARE`.
 */
function squares(bands: readonly Band[]): HTMLElement {
  const row = el('div', 'end-squares');
  row.setAttribute('aria-label', bands.map((b) => SQUARE[b]).join(''));
  for (const b of bands) row.append(el('i', `sq band-${b}`));
  return row;
}

/** End-of-run panels, shown in the card's place. */
export class EndScreen {
  readonly root = el('div', 'card end');
  private timer = 0;

  constructor(parent: HTMLElement) {
    this.root.hidden = true;
    parent.appendChild(this.root);
  }

  hide(): void {
    clearInterval(this.timer);
    this.root.hidden = true;
  }

  daily(opts: { day: number; altitude: number; bands: readonly Band[]; stats: Stats; onEndless: () => void }): void {
    const r = this.open();
    const text = shareText(opts.day, opts.altitude, opts.bands, location.origin + location.pathname);

    const head = el('div', 'card-head');
    head.append(el('span', '', `Léghajó #${opts.day}`), el('span', 'card-title', 'Napi kör vége'));
    const stats = el('div', 'end-stats');
    for (const [v, k] of [
      [opts.stats.played, 'játék'],
      [opts.stats.streak, 'sorozat'],
      [opts.stats.bestStreak, 'leghosszabb'],
      [num.format(opts.stats.bestAltitude), 'rekord m'],
    ] as const) {
      const d = el('div');
      d.append(el('b', '', String(v)), el('span', '', k));
      stats.append(d);
    }

    const copyBtn = el('button', 'btn primary', 'Copy');
    copyBtn.addEventListener('click', async () => {
      copyBtn.textContent = (await copy(text)) ? 'Másolva!' : 'Nem sikerült';
      setTimeout(() => (copyBtn.textContent = 'Copy'), 1600);
    });
    const endless = el('button', 'btn', 'Végtelen mód');
    endless.addEventListener('click', opts.onEndless, { once: true });
    const row = el('div', 'end-actions');
    row.append(endless, copyBtn);

    const next = el('p', 'card-note');
    const tick = () => (next.textContent = `Következő feladvány: ${hms(msUntilNextDay())}`);
    tick();
    this.timer = window.setInterval(tick, 1000);

    r.append(
      head,
      el('div', 'end-rank', rankFor(opts.altitude)),
      el('div', 'card-target', `${num.format(opts.altitude)} m`),
      squares(opts.bands),
      stats,
      row,
      next,
    );
    copyBtn.focus();
  }

  endless(opts: { rounds: number; peak: number; best: number; newBest: boolean; onAgain: () => void; onDaily: () => void }): void {
    const r = this.open();
    const head = el('div', 'card-head');
    head.append(el('span', '', 'Végtelen mód'), el('span', 'card-title', `${opts.rounds} kör`));
    const again = el('button', 'btn primary', 'Újra');
    again.addEventListener('click', opts.onAgain, { once: true });
    const daily = el('button', 'btn', 'Napi eredmény');
    daily.addEventListener('click', opts.onDaily, { once: true });
    const row = el('div', 'end-actions');
    row.append(daily, again);
    r.append(
      head,
      el('div', 'end-rank', 'Visszazuhantál a csatornába!'),
      el('p', 'card-q', 'Legmagasabb pont:'),
      el('div', 'card-target', `${num.format(opts.peak)} m`),
      el('p', 'card-note', opts.newBest ? 'Új rekord!' : `Rekord: ${num.format(opts.best)} m`),
      row,
    );
    again.focus();
  }

  private open(): HTMLElement {
    clearInterval(this.timer);
    this.root.replaceChildren();
    this.root.hidden = false;
    return this.root;
  }
}
