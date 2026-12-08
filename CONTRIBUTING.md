# Contributing

Thanks for helping! A few rules keep the project healthy.

1. **Don't require a server change.** The server is private. A feature must work through the protocol: entity `attrs`, custom `x-*` entities, program config, the report query language or plan features. If you think the protocol itself must change, open an issue first.
2. **Use the glossary.** Names in code follow [GLOSSARY.md](./GLOSSARY.md): Guest, Customer, Register, Accrual, Redemption, etc.
3. **Extension points:**
   - New asset pack: `packages/assets/packs/<id>/` (original or permissively licensed artwork, license stated in `pack.json`).
   - New mechanic UI: `packages/mechanics`.
   - New report: `packages/reports/<id>.json`.
4. **Quality:** `pnpm lint && pnpm typecheck && pnpm test` must pass. UI changes need RU and EN strings. CI also runs the Playwright E2E suite (`pnpm e2e`, see [tools/e2e](./tools/e2e/README.md)); run it locally when you change a user flow.
5. **Security:** never commit secrets or personal data. Report vulnerabilities privately (see [SECURITY.md](./SECURITY.md)). CI stays read-only: no secrets, no deploy steps, no `pull_request_target`, third-party actions pinned by SHA ([ADR-0006](./docs/adr/0006-local-only-deploy.md)).
6. **CLA:** the CLA Assistant bot asks you to sign the [CLA](./CLA.md) on your first pull request.

Code, comments and commit messages are in English. Design docs in `docs/` are in Russian: [vision](./docs/vision.md), [architecture](./docs/architecture.md), [protocol draft](./docs/protocol.md), [decisions](./docs/adr/).
