import championsJson from './champions.json';
import itemsJson from './items.json';
import metaJson from './meta.json';
import skinsJson from './skins.json';
import type { Champion, Item, Skin } from './types';

export type { Champion, Item, Skin } from './types';

export const champions: readonly Champion[] = championsJson as Champion[];
export const items: readonly Item[] = itemsJson as Item[];
export const skins: readonly Skin[] = skinsJson as Skin[];
export const meta = metaJson;
