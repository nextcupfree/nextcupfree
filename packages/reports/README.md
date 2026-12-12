# @nextcupfree/reports

Report definitions of the admin Statistics page: one `<id>.json` per report next to `package.json` — a query of the report language plus how to show it. A new report is a new file: no server change, no code change.

See [docs/protocol.md](../../docs/protocol.md) («Язык отчётов») and [docs/architecture.md](../../docs/architecture.md).

## Adding a report

1. Create `<id>.json` (the id equals the file name), valid against [`report-definition.schema.json`](../protocol/schemas/report-definition.schema.json):
   - `title` and `description` (`LocalizedText`): `ru` and `en` are required, `kk`, `uz` and `de` are optional (the apps show `en` where a language is missing); the built-in reports have all five;
   - `query` — a `POST /query` body without `timeZone` (the admin adds the time zone of the business);
   - `view.type` — `number` (first measure of the single row), `line` or `bar` (`x` — a time dimension, `y` — a measure; `fold: "weekday"` folds day buckets into days of the week), `table`, or `ratio` (first measure of `query` divided by the first measure of `denominator`, shown as a percentage);
   - `view.format` — `money` (the values are kopecks, shown in rubles) or `rating` (average ratings with one decimal; a line uses the fixed axis 1–5);
   - `requiresFeature` — a plan feature; without it the card is shown locked and the query is not run. The paid breakdowns (`visits-by-location`, `guests-by-location`, `stamps-by-cashier`, `redemptions-by-cashier`, `feedback-by-location`, `feedback-by-cashier`) use `reports.builder`.
   - An `x` of `locationId`, `registerId`, `staffId` or `programId` is shown with entity names (Location, Register, Staff display name, Program); `null` and missing ids get their own labels. `customerId` in a `table` lists Guest markers (top guests).
2. Add the id to `layout` in `src/index.ts` (the order of the cards).
3. `pnpm --filter @nextcupfree/reports test` and `pnpm --filter @nextcupfree/protocol test` check the file against the schema and the `Query` component.

## API

```ts
import { reportDefinitions, layout, allDefinitions, textFor } from "@nextcupfree/reports";
```

- `reportDefinitions` — definitions in `layout` order.
- `allDefinitions` — every file found, by id.
- `textFor(text, locale)` — a `title` or `description` in the UI language, `en` when that language is missing.

The loader uses Vite's `import.meta.glob`, so it works in Vite and Vitest.
