# Asset packs

Each pack is a folder `packs/<id>/` containing `pack.json` and its images (SVG preferred).

```json
{
  "id": "coffee-classic",
  "title": { "ru": "Классические чашки", "en": "Classic cups" },
  "stamp": { "empty": "cup-empty.svg", "filled": "cup-filled.svg" },
  "reward": "cup-reward.svg",
  "preview": "preview.svg",
  "license": "CC0-1.0",
  "author": "nextcupfree"
}
```

Rules: original or permissively licensed artwork only; state the license in `pack.json`.
