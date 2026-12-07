# @nextcupfree/conformance

Protocol conformance suite. Checks core invariants through the SDK: only staff accrue, businesses are isolated, program limits hold under concurrency, retries are idempotent, events reach the register, the Origin check and rate limits apply, welcome Stamps go to a new Customer once, and with carry-over off the balance never exceeds the reward cost.

| Suite | Checks |
|---|---|
| `meta` | protocol version and supported range |
| `scan` | Customer, Guest marker, device cookie, 60-second dedupe, isolation of Customer ids |
| `welcome` | welcome Stamps on the first scan only, per Customer, in `scan.created`, outside cooldown and daily limits |
| `accrual` | staff only, location restriction, limits, idempotent retries, concurrency |
| `carry-over` | cap at the reward cost with `allowed`, `carryOver: true`, welcome counts, check order |
| `events`, `feed` | register stream and Scan feed |
| `origin`, `rate-limit` | Origin check and `RATE_LIMITED` |

Operations a server answers with `NOT_IMPLEMENTED` can be wrapped in `skipIfNotImplemented(ctx, fn)` so the test is skipped instead of failed.

```sh
pnpm conformance --server http://127.0.0.1:8080
```

The server must be a test build: the suite resets data and moves the clock through `/_test/*`. The server URL must be an allowed `Origin`. Suites run one at a time because they share the server.

See [docs/architecture.md](../../docs/architecture.md) and [docs/protocol.md](../../docs/protocol.md).
