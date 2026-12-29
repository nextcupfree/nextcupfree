# @nextcupfree/mock-server

Simplified in-memory server for local development. It implements protocol v0.1 with real invariants, permissions and quotas, simulates Web Push through a dev panel and takes no payments. It passes the whole `@nextcupfree/conformance` suite.

```sh
pnpm --filter @nextcupfree/mock-server start   # mock-server listening on http://127.0.0.1:4010
pnpm conformance:mock                          # fresh mock on a free port + the conformance suite
```

Node runs the TypeScript sources directly; there is no build step. State lives in memory and is lost on restart; `POST /api/v1/_test/reset` clears it.

## Environment

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `4010` | `0` picks a free port |
| `HOST` | `127.0.0.1` | listen address |
| `MOCK_ORIGINS` | — | extra allowed `Origin`s, comma-separated; the server's own URL, `localhost` and `127.0.0.1` on its port, `MOCK_GUEST_APP_URL` and `MOCK_ADMIN_APP_URL` are always allowed |
| `MOCK_TEST_SUPPORT` | on | `0` turns off `/_test/*` and the dev panels |
| `MOCK_GUEST_APP_URL` | `http://localhost:5173` | guest app the dev panel's "Tap" links open |
| `MOCK_ADMIN_APP_URL` | `http://localhost:5174` | admin app: base of invite links and of the emails panel's sign-in links |
| `MOCK_WALLET_PROVIDERS` | `apple,google` | simulated Wallet providers listed in `/meta.walletProviders`, comma-separated; `off` or empty turns Wallet passes off |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error` |

## Simulated push

Nothing is delivered. Every notification the server would send (redemption confirmations, broadcasts) is recorded:

- `GET /_dev/push` — an HTML page with the notifications, newest first. "Tap" opens the guest app at the notification URL with `confirmToken`, like a notification click; a broadcast without a URL opens the card of its business.
- `GET /api/v1/_test/notifications?customerId=…` — the same as JSON, for tests.
- Emails (sign-in, sign-up, invites, guest recovery) are recorded the same way:
  - `GET /_dev/emails` — an HTML page with the emails, newest first. "Open link" opens the link the email would carry: `<MOCK_ADMIN_APP_URL>/sign-in?token=…` for staff emails, `<MOCK_ADMIN_APP_URL>/feedback?rating=low&status=unread` for low ratings, `<MOCK_ADMIN_APP_URL>/unsubscribe?token=…` for the Weekly email (its text is shown too), `<MOCK_GUEST_APP_URL>/recover?token=…` for guest recovery.
  - `GET /api/v1/_test/emails?to=…` — the same as JSON, for tests.

`GET /api/v1/meta` returns an ephemeral VAPID public key, so the guest app can subscribe to push as usual.

## Simulated Wallet passes

Apple Wallet and Google Wallet are simulated (docs/protocol.md «Карты в Wallet»); nothing is sent to Apple or Google:

- Apple: the `.pkpass` from the download link is a real zip with `pass.json`, `manifest.json` and images, but its `signature` file is the bytes `simulated`, so a real iPhone does not accept it. The Apple Wallet web service (`/api/v1/wallet/apple/v1/…`) works as described in the protocol.
- Google: the save link opens `GET /_dev/wallet/google/<jwt>`, an HTML page with the card from the JWT. «Сохранить» marks the pass saved, as Google would after the guest confirms.
- Pass updates (Apple pushes, Google object and class updates) are recorded instead of being sent: `GET /api/v1/_test/wallet-updates?customerId=…`.

## Broadcasts

`broadcast.send` selects the Push-ready Customers of the segment within the broadcast quotas and gives each recipient a due time: `scheduledAt` or now, moved out of quiet hours (22:00–09:00 in the time zone of the Location of the Customer's latest Scan, `Europe/Moscow` without one). A dispatcher checks due recipients every second (and before `GET /_test/notifications`), checks the consent again and records the notification. Move the clock with `POST /api/v1/_test/clock` to reach 09:00 or `scheduledAt`. A broadcast or `winBack` reminder with an `offer` creates the Personal offer when it is recorded, and the next staff accrual gives its bonus.

Every business starts on the free plan. `POST /api/v1/_test/businesses` takes `plan: { features, quotas }` to test paid features such as `broadcasts.segments` and `broadcasts.scheduled`.

`POST /query` runs report queries over the in-memory data of the caller's business: every dataset, measure, time bucket and validation rule of docs/protocol.md («Язык отчётов»), at most `limits.queryMaxRows` (10 000) rows. A deleted guest leaves `customers` but its Scans, Operations, Redemptions and notifications stay.

`POST /export` (plan feature `export`) writes the rows of a dataset as JSON or CSV with the rules of docs/protocol.md («Выгрузка»): default columns, order by `createdAt` and `id`, BOM, `,` or `;`, local time in `timeZone`, quoting and the `'` prefix against spreadsheet formulas. The datasets `operations`, `scans` and `redemptions` have `locationId`, the current Location of the row's Register.

## In the browser

`@nextcupfree/mock-server/browser` runs the same services in a page, for the live demo (`apps/demo`). `createBrowserMock({ origin })` returns:

- `createFetch()`: a `fetch` for one visitor role with its own cookies, event streams included;
- `onNotification(cb)` and `onRequest(cb)`: every recorded notification and the id of every operation that succeeded;
- `close()`: stops the timers and streams.

Code that needs Node (`node:*`, `Buffer`, reading `openapi.yaml`, `ajv`, passkey checks) sits behind the `#…` entries of `imports` in `package.json`; each has a `*.browser.ts` twin. The browser build does not check requests against JSON Schema, because `ajv` generates code and the page's CSP forbids that. `*.browser.test.ts` files run with the browser twins. After changing `openapi.yaml`, run `generate`: it also writes the route table the browser uses.

## Not implemented

Nothing: the mock answers every operation of the protocol. `notImplementedOperations` in `src/platform/router.ts` stays for future protocol operations, which answer HTTP 501 `NOT_IMPLEMENTED` with `details.operation` until the mock covers them.

## Passkeys

Staff sign-in and guest recovery passkeys are verified with `@simplewebauthn/server`. The RP ID is the host of the request `Origin`; challenges are single-use and expire after 5 minutes.

## Development

```sh
pnpm --filter @nextcupfree/mock-server test        # unit tests
pnpm --filter @nextcupfree/mock-server typecheck
pnpm --filter @nextcupfree/mock-server generate    # regenerate types after openapi.yaml changes
```

Types come only from the generated `src/generated/schema.ts`; the contract (`openapi.yaml`) is read at runtime for routing and validation. Code generation uses the root `openapi-typescript` with TypeScript 5.9.

See [docs/architecture.md](../../docs/architecture.md).
