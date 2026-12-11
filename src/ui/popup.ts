import type { Band } from '../game/types';
import { el } from './dom';

const WORD: Record<Band, string> = {
  perfect: 'BULLSEYE!',
  great: 'SO CLOSE!',
  good: 'NICE!',
  ok: 'NOT BAD',
  bad: 'OFF…',
  miss: 'WAY OFF!',
};

/**
 * Big text that bursts out next to the ship after an answer: the verdict,
 * the meters and the combo. Pure CSS animation; it removes itself.
 */
export function popup(parent: HTMLElement, band: Band, climb: number, combo: number, timedOut: boolean): void {
  parent.querySelectorAll('.popup').forEach((old) => old.remove());
  const p = el('div', `popup band-${band}`);
  p.setAttribute('aria-hidden', 'true');
  p.append(
    el('b', 'popup-word', timedOut ? "TIME'S UP!" : WORD[band]),
    el('span', 'popup-meters', climb >= 0 ? `+${climb} m` : `−${-climb} m`),
  );
  if (band === 'perfect' && !timedOut) p.append(el('span', 'popup-exact', 'EXACT HIT!'));
  if (combo > 1) p.append(el('span', 'popup-combo', `COMBO ×${combo}`));
  parent.appendChild(p);
  p.addEventListener('animationend', (e) => {
    if (e.target === p) p.remove();
  });
  // fallback if animations are off
  setTimeout(() => p.remove(), band === 'perfect' ? 3800 : 2600);
}
