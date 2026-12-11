import championsJson from './champions.json';
import itemsJson from './items.json';
import metaJson from './meta.json';
import type { Champion, Item } from './types';

export type { Champion, Item } from './types';

export const champions: readonly Champion[] = championsJson as Champion[];
export const items: readonly Item[] = itemsJson as Item[];
export const meta = metaJson;
