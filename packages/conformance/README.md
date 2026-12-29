# @nextcupfree/conformance

Protocol conformance suite. Checks core invariants through the SDK: only staff accrue, businesses are isolated, program limits hold under concurrency, retries are idempotent, events reach the register and the guest, the Origin check and rate limits apply, welcome Stamps go to a new Customer once, with carry-over off the balance never exceeds the reward cost, a Personal offer is given once and only before its deadline, and counters change on a redemption only after the guest confirms it.

| Suite | Checks |
|---|---|
| `meta` | protocol version and supported range |
| `scan` | Customer, Guest marker, device cookie, 60-second dedupe, isolation of Customer ids |
| `welcome` | welcome Stamps on the first scan only, per Customer, in `scan.created`, outside cooldown and daily limits |
| `accrual` | staff only, location restriction, limits, idempotent retries, concurrency |
| `carry-over` | cap at the reward cost with `allowed`, `carryOver: true`, welcome counts, check order |
| `events`, `feed` | register stream and Scan feed |
| `origin`, `rate-limit` | Origin check and `RATE_LIMITED` |
| `redemption` | request, one-time confirmation token, resend, cancel, 5-minute expiry, events, isolation |
| `push` | push-ready needs a Push subscription and the Marketing consent; consent withdrawal |
| `attrs` | read and write rights per scope and role, JSON Merge Patch, entity schemas (per business, `x-*` kinds), `attrs.maxBytes` |
| `entities` | creatable and read-only kinds, isolation, Cashier rights, staff management, business, location and register updates, Register code renewal, filters and cursor pages, archiving, `x-*` |
| `quotas` | free plan `locations.max`, `registers.max`, `programs.max` |
| `broadcasts` | `broadcast.send` check order, plan features `broadcasts.segments` and `broadcasts.scheduled`, Push-ready recipients only, yearly and weekly quotas, quiet hours by Location time zone, scheduled delivery, cancel, consent re-check at delivery, idempotent replay |
| `adjust` | `operation.adjust`: Owner only, no program limits, never below zero |
| `auth` | sign-up and email links, single-use and 15-minute links, single-use 7-day invites, logout of one session, sessions of deleted staff, passkeys |
| `weekly-email` | numbers of the last week, guests who came back and their receipts, one email a week, no email for an empty week, the Owner's own setting, one-click unsubscribe, isolation |
| `guest` | cards, Guest code lookup, Install link, recovery by email and passkey with merging, data deletion |

Operations a server answers with `NOT_IMPLEMENTED` are wrapped in `skipIfNotImplemented(ctx, fn)` (or `refusal(ctx, fn)` for expected errors), so the test is skipped instead of failed.

Passkeys are tested without a browser: `src/webauthn.ts` is a software authenticator (ES256 keys, `none` attestation) that answers `navigator.credentials.create()` and `get()` options.

```sh
pnpm conformance --server http://127.0.0.1:8080
pnpm conformance:mock          # against a fresh tools/mock-server; also runs in CI
```

The server must be a test build: the suite resets data and moves the clock through `/_test/*`. The server URL must be an allowed `Origin`. Suites run one at a time because they share the server.

See [docs/architecture.md](../../docs/architecture.md) and [docs/protocol.md](../../docs/protocol.md).
