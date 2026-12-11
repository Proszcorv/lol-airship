import championsJson from './champions.json';
import itemsJson from './items.json';
import loreJson from './lore.json';
import metaJson from './meta.json';
import skinsJson from './skins.json';
import type { Champion, Item, Lore, Skin } from './types';

export type { Champion, Item, Lore, Skin } from './types';

export const champions: readonly Champion[] = championsJson as Champion[];
export const items: readonly Item[] = itemsJson as Item[];
export const skins: readonly Skin[] = skinsJson as Skin[];
export const lore: Lore = loreJson as Lore;
export const meta = metaJson;
