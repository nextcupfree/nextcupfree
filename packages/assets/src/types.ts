/**
 * A title in the UI languages (docs/protocol.md «Языки»): `ru` and `en` are required,
 * `kk`, `uz` and `de` are optional; `textFor` falls back to `en`.
 */
export type LocalizedText = { ru: string; en: string; kk?: string; uz?: string; de?: string };

/**
 * A loaded Asset pack (`packs/<id>/pack.json`, format in
 * `@nextcupfree/protocol` `schemas/asset-pack.schema.json`) with image
 * file names resolved to URLs the browser can load.
 */
export type AssetPack = {
  id: string;
  title: LocalizedText;
  stamp: { empty: string; filled: string };
  reward: string;
  preview: string;
  license: string;
  author: string;
};
