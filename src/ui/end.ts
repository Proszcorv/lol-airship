import { GAME_NAME } from '../game/name';
import { msUntilNextDay } from '../game/daily';
import { rankFor, shareText, SQUARE } from '../game/rank';
import type { Stats } from '../game/storage';
import type { Band } from '../game/types';
import { dataLink, el } from './dom';

const num = new Intl.NumberFormat('en-US');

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
    head.append(el('span', '', `${GAME_NAME} #${opts.day}`), el('span', 'card-title', 'Daily complete'));
    const stats = el('div', 'end-stats');
    for (const [v, k] of [
      [opts.stats.played, 'played'],
      [opts.stats.streak, 'streak'],
      [opts.stats.bestStreak, 'best streak'],
      [num.format(opts.stats.bestAltitude), 'best (m)'],
    ] as const) {
      const d = el('div');
      d.append(el('b', '', String(v)), el('span', '', k));
      stats.append(d);
    }

    const copyBtn = el('button', 'btn primary', 'Copy');
    copyBtn.addEventListener('click', async () => {
      copyBtn.textContent = (await copy(text)) ? 'Copied!' : 'Copy failed';
      setTimeout(() => (copyBtn.textContent = 'Copy'), 1600);
    });
    const endless = el('button', 'btn', 'Endless mode');
    endless.addEventListener('click', opts.onEndless, { once: true });
    const row = el('div', 'end-actions');
    row.append(endless, copyBtn);

    const next = el('p', 'card-note');
    const tick = () => (next.textContent = `Next puzzle in ${hms(msUntilNextDay())}`);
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
      dataLink('Check the answers in the data'),
    );
    copyBtn.focus();
  }

  endless(opts: { seconds: number; answers: number; peak: number; bestSeconds: number; newBest: boolean; onAgain: () => void; onDaily: () => void }): void {
    const r = this.open();
    const head = el('div', 'card-head');
    head.append(el('span', '', 'Endless mode'), el('span', 'card-title', plural(opts.answers, 'answer')));
    const again = el('button', 'btn primary', 'Again');
    again.addEventListener('click', opts.onAgain, { once: true });
    const daily = el('button', 'btn', 'Daily result');
    daily.addEventListener('click', opts.onDaily, { once: true });
    const row = el('div', 'end-actions');
    row.append(daily, again);
    r.append(
      head,
      el('div', 'end-rank', 'Your airship sank into the sewer!'),
      el('p', 'card-q', 'You lasted'),
      el('div', 'card-target', clock(opts.seconds)),
      el('p', 'card-line', `${plural(opts.answers, 'answer')} · highest point ${num.format(opts.peak)} m`),
      el('p', 'card-note', opts.newBest ? 'New record!' : `Record: ${clock(opts.bestSeconds)}`),
      dataLink('Check the answers in the data'),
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

/** Seconds as m:ss (or h:mm:ss for very long runs). */
export function clock(seconds: number): string {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
