# @nextcupfree/mechanics

Registry `mechanic type → { guest view, admin view, config editor, config helpers }`. A new mechanic is a new entry here plus a Program counter config — no server change.

See [docs/architecture.md](../../docs/architecture.md).

## Usage

```tsx
import { resolveMechanic } from "@nextcupfree/mechanics";

const mechanic = resolveMechanic(program.mechanic); // unknown type → fallbackMechanic
<mechanic.GuestView program={program} balances={customer.balances[program.id] ?? {}} />;
<mechanic.AdminView program={program} balances={customer.balances[program.id] ?? {}} />;

// Owner's Program setup
const [config, setConfig] = useState(() => mechanic.fromProgramConfig(program));
const errors = mechanic.validateConfig(config); // field → message key; {} when valid
<mechanic.ConfigEditor value={config} onChange={setConfig} errors={errors} />;
const body = mechanic.toProgramConfig(config, program); // keeps everything else of `program`
```

Views and editors need `I18nProvider` and `ThemeScope` from `@nextcupfree/ui` above them.

## Props contract

`ProgramLike`, `RewardLike` and `CounterConfigLike` are structural subsets of the protocol's `ProgramConfig`, `Reward` and `CounterConfig`: SDK objects can be passed as they are, and `mechanics` does not depend on the SDK. `assetPack` may be passed resolved; otherwise the view resolves `program.assetPack` (unknown → default pack).

## stamps

- **GuestView** — a card of `slots` cells (the largest reward cost of the `stamps` counter), Stamps from the Asset pack, the Reward icon at each reward cost (dimmed until reached), "N more to …", "Reward is ready", "+N on the next card".
- **AdminView** — `filled / slots`, a progress bar, a badge per reached Reward, `+N` beyond the card.
- **ConfigEditor** — reward title and cost, welcome Stamps, carry-over, max per accrual, max per 24 hours, the pause between accruals in hours (stored as `cooldownMinutes`), Asset pack. There is no "start a new card" option: a new card always starts after a Reward (`docs/protocol.md`).
- `toProgramConfig` edits the first reward of the `stamps` counter and keeps other counters, rewards, unknown keys and attrs. `validateConfig` mirrors the protocol rules (`welcome` < reward cost, limits ≥ 1) and also requires a reward title; the server stays authoritative.
- A Program without a `stamps` counter or reward is shown by the fallback view.

## points

- **GuestView** — the balance («200 баллов»), «1 балл = 1 ₽ скидки» when the counter has `spend`, the reward showcase with progress per reward, the expiry date.
- **AdminView** — the balance, a badge per reward the guest can redeem, the expiry date.
- **ConfigEditor** — cashback percent (0.01…100, stored as `earn.basisPoints`), the points discount on/off and its share (`spend.maxPercent`), up to 20 rewards (new ones get the first free `reward-N`), welcome points, limits, expiry in days (`expireAfterDays`, empty — never).
- `toProgramConfig` always sets `carryOver: true` (the protocol requires it for `earn`/`spend`) and keeps other counters, rewards, unknown keys and attrs. `validateConfig` also requires a way to spend points: the discount or at least one reward.

## Units, reminders and expiry

- `unitsKey` names a plural message of the mechanic's units; apps write counts with `formatUnits(locale, program, count)` («25 баллов», «3 stamps»), a bare number for an unknown mechanic.
- `reminderKinds` lists the Reminder rules the admin offers for the mechanic (`almostThere` makes sense for stamps only); `expiring` is shown only while a counter has `expireAfterDays`.
- Views take `balanceExpiresAt` (counter → timestamp, `customer.balanceExpiresAt[programId]`) and show «Сгорят 7 января» with `ExpiryLine`. The stamps editor has the same optional expiry.
- `formatRubles(kopecks, locale)` formats `receiptAmount` values for both apps.

## Adding a mechanic

1. `src/<type>/` with `GuestView`, `AdminView`, `ConfigEditor` and the config helpers; strings go to `mechanicsMessages` (RU and EN), including a `units.<type>` plural message.
2. Export a `MechanicDefinition` (with `unitsKey` and `reminderKinds`) and add it to `mechanics` in `src/registry.ts`.
3. If the mechanic needs new server behavior (operation types, confirmation rules, quotas), stop: that is a server change (ADR-0004).
