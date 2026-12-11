import type { Band } from './types';

/** Rank by final altitude (meters), lowest first. Tied to the city's zones. */
export const RANKS: readonly (readonly [number, string])[] = [
  [0, 'A csatorna foglya'],
  [300, 'Zaun ködében'],
  [1000, 'Kijutottál a szmogból'],
  [1600, 'Piltover felett'],
  [1900, 'A csillagokig'],
];

export function rankFor(altitude: number): string {
  let name = RANKS[0][1];
  for (const [min, n] of RANKS) if (altitude >= min) name = n;
  return name;
}

export const SQUARE: Record<Band, string> = {
  perfect: '🟦',
  good: '🟨',
  ok: '🟩',
  bad: '🟫',
  miss: '⬛',
};

const num = new Intl.NumberFormat('hu-HU');

/** Spoiler-free result to paste anywhere. */
export function shareText(day: number, altitude: number, bands: readonly Band[], url: string): string {
  return [
    `Léghajó #${day} – ${num.format(altitude)} m`,
    bands.map((b) => SQUARE[b]).join(''),
    rankFor(altitude),
    url,
  ].join('\n');
}
