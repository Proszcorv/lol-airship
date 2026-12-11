import { GAME_NAME } from './name';
import type { Band } from './types';

/** Rank by final altitude (meters), lowest first. Tied to the city's zones. */
export const RANKS: readonly (readonly [number, string])[] = [
  [0, 'Stuck in the sewer'],
  [300, 'Lost in the Zaun fog'],
  [1000, 'Out of the smog'],
  [1700, 'Above Piltover'],
  [2300, 'To the stars'],
];

export function rankFor(altitude: number): string {
  let name = RANKS[0][1];
  for (const [min, n] of RANKS) if (altitude >= min) name = n;
  return name;
}

export const SQUARE: Record<Band, string> = {
  perfect: '🌟',
  great: '🟦',
  good: '🟨',
  ok: '🟩',
  bad: '🟫',
  miss: '⬛',
};

const num = new Intl.NumberFormat('en-US');

/** Spoiler-free result to paste anywhere. */
export function shareText(day: number, altitude: number, bands: readonly Band[], url: string): string {
  return [
    `${GAME_NAME} #${day} – ${num.format(altitude)} m`,
    bands.map((b) => SQUARE[b]).join(''),
    rankFor(altitude),
    url,
  ].join('\n');
}
