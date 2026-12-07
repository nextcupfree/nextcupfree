# @nextcupfree/conformance

Protocol conformance suite. Checks core invariants through the SDK: only staff accrue, businesses are isolated, program limits hold under concurrency, retries are idempotent, events reach the register, the Origin check and rate limits apply.

```sh
pnpm conformance --server http://127.0.0.1:8080
```

The server must be a test build: the suite resets data and moves the clock through `/_test/*`. The server URL must be an allowed `Origin`. Suites run one at a time because they share the server.

See [docs/architecture.md](../../docs/architecture.md) and [docs/protocol.md](../../docs/protocol.md).
