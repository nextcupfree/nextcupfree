# nextcupfree

**App-free loyalty for small businesses.** A guest scans the QR code at the register, and the loyalty card opens right in the browser: no app to install, no sign-up. Buy 6 coffees and get the next cup free. The business gets something more valuable: a base of regulars who agreed to receive push notifications.

[Русская версия](./README.ru.md)

## How it works

1. The owner signs up, creates a program ("6 stamps → free coffee", or 5 % of every bill back in points) and prints a QR code for every register.
2. The guest scans the QR code after buying. Their card opens in the browser, and the site remembers them. A Telegram, Yandex ID, VK ID, Google or Apple account linked on the card brings the cards back on a new phone, and the card can also live in Apple Wallet or Google Wallet.
3. The cashier sees the scan live on the register page and adds a stamp.
4. To claim the reward, the guest enables notifications (on iOS: *Add to Home Screen* first) and confirms the redemption from the notification.
5. The owner can then send promotions to customers who opted in.

## This repository

This repository holds the frontends and the contract. The production server is private and talks to them only through the versioned protocol in `packages/protocol`. The goal is that new fields, asset packs, mechanics and reports **never require a server change**.

| Path | What |
|---|---|
| `apps/client` | Guest PWA |
| `apps/admin` | Owner & cashier PWA |
| `apps/demo` | Live demo (both apps on the in-browser mock server) and payback calculator |
| `packages/protocol` | API contract (OpenAPI + JSON Schema) |
| `packages/sdk` | Typed client |
| `packages/ui` | Shared components, i18n |
| `packages/assets` | Asset packs (cups, pizza, …) |
| `packages/mechanics` | Loyalty mechanic UIs |
| `packages/reports` | Declarative reports |
| `packages/conformance` | Protocol test suite for any server |
| `tools/mock-server` | In-memory server for development and the live demo |

Status: **preparing the first release**. The guest app and the admin app are built and tested against the mock server and the private server (protocol `0.1.6`); a pilot with the first coffee shops comes next. See [docs/roadmap.md](./docs/roadmap.md).

## Docs (in Russian)

- [Product vision](./docs/vision.md)
- [Architecture](./docs/architecture.md)
- [Protocol](./docs/protocol.md)
- [Security & deploy](./docs/security.md)
- [Roadmap](./docs/roadmap.md)
- [Pilot guide](./docs/pilot.md)
- [Glossary](./GLOSSARY.md)
- [Decisions (ADR)](./docs/adr)

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md). Contributions require signing the [CLA](./CLA.md).

## License

[AGPL-3.0](./LICENSE)
