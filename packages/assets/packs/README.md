# Asset packs

Each pack is a folder `packs/<id>/` containing `pack.json` and its images (SVG preferred). The folder name equals `id` (kebab-case).

```json
{
  "id": "coffee-classic",
  "title": { "ru": "Классические чашки", "en": "Classic cups", "kk": "Классикалық кеселер", "uz": "Klassik piyolalar", "de": "Klassische Tassen" },
  "stamp": { "empty": "cup-empty.svg", "filled": "cup-filled.svg" },
  "reward": "cup-reward.svg",
  "preview": "preview.svg",
  "license": "CC0-1.0",
  "author": "nextcupfree"
}
```

| Pack | Title |
|---|---|
| `coffee-classic` | Classic cups (default) |
| `bakery-croissant` | Croissants |
| `pizza-slice` | Pizza |
| `simple-star` | Stars (fits any business) |

## Adding a pack

1. Create `packs/<id>/` with `pack.json` (format: `packages/protocol/schemas/asset-pack.schema.json`) and the four images.
2. Icons: square `viewBox="0 0 64 64"`; `empty` is an outline on a white fill, `filled` is colored, `reward` is clearly distinct. They must read on light and dark cards.
3. `title`: `ru` and `en` are required; `kk` (Kazakh, Cyrillic), `uz` (Uzbek, Latin script) and `de` are optional. Where a language is missing, the apps show the `en` title. The built-in packs have all five.
4. `preview`: a strip of four icons (filled, filled, empty, reward), `viewBox="0 0 256 64"`.
5. Run `pnpm --filter @nextcupfree/assets test` and `pnpm --filter @nextcupfree/protocol test`.

No code change is needed: the loader finds the folder.

## Rules

- Original or permissively licensed artwork only; state the SPDX license in `pack.json`.
- SVGs must be static images: a `viewBox`, no `<script>`, no `<foreignObject>`, no `on*` event attributes, no links to `http(s):`, `data:` or `javascript:` URLs. The test suite enforces this.
