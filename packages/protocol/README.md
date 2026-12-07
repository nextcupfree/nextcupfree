# @nextcupfree/protocol

The contract between frontends and any server, semver-versioned. Semantics: [docs/protocol.md](../../docs/protocol.md).

| File | What it is |
|---|---|
| `openapi/openapi.yaml` | OpenAPI 3.0.3: every endpoint, body, error and SSE event (`x-events`) of protocol v0.1 |
| `schemas/asset-pack.schema.json` | JSON Schema 2020-12 of `packages/assets/packs/<id>/pack.json` |
| `schemas/report-definition.schema.json` | JSON Schema 2020-12 of `packages/reports/<id>.json` |
| `src/index.ts` | `PROTOCOL_VERSION`, equal to `info.version` |

A server may not implement every operation yet: such operations answer HTTP 501 `NOT_IMPLEMENTED`.

```sh
pnpm --filter @nextcupfree/protocol lint   # redocly
pnpm --filter @nextcupfree/protocol test   # contract tests: coverage of docs/protocol.md, conventions, example documents
```

Contract tests check that every endpoint of `docs/protocol.md` exists with its `operationId`, error responses use the common envelope, mutations accept `Idempotency-Key`, the program and report examples of `docs/protocol.md` and the `coffee-classic` asset pack validate against their schemas.

See [docs/architecture.md](../../docs/architecture.md).
