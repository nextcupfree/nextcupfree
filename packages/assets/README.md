# @nextcupfree/assets

Asset packs for Stamps and Rewards. One folder per pack under `packs/<id>/` with a `pack.json`. Adding a pack needs no server change (Programs store only the pack id) and no code change (packs are discovered by folder).

See [docs/architecture.md](../../docs/architecture.md) and [packs/README.md](packs/README.md).

## API

```ts
import { assetPacks, resolveAssetPack } from "@nextcupfree/assets";

const pack = resolveAssetPack(program.assetPack); // unknown or missing id → "coffee-classic"
pack.stamp.empty; pack.stamp.filled; pack.reward; pack.preview; // image URLs
pack.title.ru; pack.title.en;
```

- `assetPacks` — every valid pack, `coffee-classic` first, then by id.
- `getAssetPack(id)` — the pack or `undefined`.
- `resolveAssetPack(id)` — the pack or the default one; a card always renders.

A pack with an invalid `pack.json`, an id that differs from its folder or a missing file is skipped (with a warning in development).

## Note for apps

The loader uses Vite's `import.meta.glob`, so it works in Vite and Vitest. Vite inlines files smaller than 4 KB as `data:` URLs: the app's CSP must allow `img-src 'self' data:`, or the app sets `build.assetsInlineLimit: 0`.

## Scripts

`pnpm --filter @nextcupfree/assets test` checks every pack: id equals the folder, files exist, SVGs are safe. The schema check lives in `packages/protocol` (`asset-pack.schema.json`).
