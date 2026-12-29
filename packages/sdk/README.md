# @nextcupfree/sdk

Typed protocol client generated from `@nextcupfree/protocol`. The only way apps talk to a server.

```ts
import { createClient, ProtocolError } from "@nextcupfree/sdk";

const api = createClient({ baseUrl: "https://example.org/api/v1" });
const card = await api.guest.scan({ registerCode });
for await (const ev of api.registers.events(registerId)) {
  // ev.type narrows ev.data; duplicates after reconnect are dropped
}
```

| Group | Covers |
|---|---|
| `meta()` | `GET /meta` |
| `guest` | scan, cards, events, push subscription and Marketing consent, Install link, Redemption confirmation, Guest code, client attrs, data deletion, `recovery` (passkey, email) |
| `auth` | staff sign-up, email link, passkeys, invite, logout, session, unsubscribing from the Weekly email |
| `registers` | Scan feed, register events, Guest code lookup |
| `entities`, `entitySchemas` | CRUD of `/entities/{kind}` (incl. `x-*`), attrs patches, attrs JSON Schemas |
| `commands` | `accrual.create`, `redemption.*`, `operation.adjust`, `staff.invite`, `broadcast.send` |
| `reports` | `/query`, `/export` as CSV or JSON |
| `testSupport` | `/_test/*` of test builds |

Request and response types come from the generated `operations`; `RegisterEvent` and `GuestEvent` are unions over the `x-events` of each stream.

- Mutations send a fresh `Idempotency-Key`; retries after network errors or 5xx reuse it. Commands take `{ idempotencyKey }` as a second argument, so an app can repeat a call whose outcome is unknown (a "Retry" button) with the same key.
- Error envelopes become `ProtocolError` with `code`, `status`, `details` and `requestId` (`X-Request-Id`). `LIMIT_EXCEEDED` carries `details.limit` (`maxPerOperation` | `carryOver` | `cooldownMinutes` | `maxPerDay`) and `details.allowed`.
- `NOT_IMPLEMENTED` (HTTP 501) means the server does not implement the operation yet; it is not retried.
- Event streams reconnect with `Last-Event-ID`; `onConnection` reports `open` and `reconnecting` for a live indicator.
- `testSupport.*` works only against test builds of a server.

Types are generated with `pnpm --filter @nextcupfree/sdk generate` (root `openapi-typescript` with TypeScript 5.9, which it still needs). A test checks that every `operationId` of `openapi.yaml` has an SDK method.

See [docs/architecture.md](../../docs/architecture.md).
