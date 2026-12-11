/** Answer quality, best to worst. `miss` is "way off" (or out of time). */
export type Band = 'perfect' | 'good' | 'ok' | 'bad' | 'miss';

/**
 * 'name': name a champion/item nearest a target value;
 * 'guess': type the value of a given champion/item;
 * 'exact': pick 3 that sum to a target (a later, separate mode).
 */
export type RoundKind = 'name' | 'guess' | 'exact';
