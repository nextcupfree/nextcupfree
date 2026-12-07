# @nextcupfree/sdk

Typed protocol client generated from `@nextcupfree/protocol`. The only way apps talk to a server.

```ts
import { createClient, ProtocolError } from "@nextcupfree/sdk";

const api = createClient({ baseUrl: "https://example.org/api/v1" });
const card = await api.guest.scan({ registerCode });
for await (const ev of api.registers.events(registerId)) {
  // scan.created | accrual.created; duplicates after reconnect are dropped
}
```

- Mutations send a fresh `Idempotency-Key`; retries after network errors or 5xx reuse it.
- Error envelopes become `ProtocolError` with `code`, `status` and `details`.
- Event streams reconnect with `Last-Event-ID`.
- `testSupport.*` works only against test builds of a server.

Types are generated with `pnpm --filter @nextcupfree/sdk generate`. This first version covers the first protocol slice only.

See [docs/architecture.md](../../docs/architecture.md).
