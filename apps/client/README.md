# @nextcupfree/client

Guest PWA served at `nextcupfree.com`: QR scan → loyalty card, Guest marker and Stamps, push subscription with Marketing consent, Redemption confirmation from the notification, iOS install flow (ADR-0008), card recovery, data deletion. Talks to the server only through `@nextcupfree/sdk` (`/api/v1`, same origin).

## Run against the mock server

```sh
pnpm --filter @nextcupfree/mock-server start   # http://127.0.0.1:4010
pnpm --filter @nextcupfree/client dev          # http://localhost:5173
pnpm dev:cashier                               # seeds a business, plays the cashier
```

The dev server proxies `/api` and `/_dev` to `MOCK_URL` (default `http://127.0.0.1:4010`). `pnpm dev:cashier` prints the guest link `http://localhost:5173/q/<registerCode>`; each Scan gets one Stamp, and once the balance reaches the Reward cost and the Customer is push-ready it requests a Redemption. `--no-auto` only prints register events. `--mock` (or `MOCK_URL`, default `http://127.0.0.1:4010`) points the script at another mock server, `--app` (or `APP_URL`, default `http://localhost:5173`) changes the printed guest link; flags win over the variables.

Push is not delivered by the mock: open `http://127.0.0.1:4010/_dev/push` and press "Tap" — it opens `/redemptions/<id>?confirmToken=…` like a notification click. Real Web Push needs HTTPS: on a phone use a tunnel to the dev server (iOS also needs the app added to the Home Screen).

The same flows run automatically in the Playwright E2E suite: `pnpm e2e` ([tools/e2e](../../tools/e2e/README.md)).

## Routes

| Path | Slice | What |
|---|---|---|
| `/` | `my-cards` | all cards, recovery nudge, Install link claim (`?install=<token>`) |
| `/bag?code=` | `bag-code` | a Bag code from a delivery or takeaway bag: one Stamp, then the card |
| `/q/:registerCode` | `scan` | registers the Scan, then opens the card |
| `/cards/:businessId` | `card` | Guest marker, Stamps, Prepaid packs (`packs`), Personal offers, push panel, pending Redemption, guest code |
| `/redemptions/:redemptionId` | `redemption` | confirms with `?confirmToken=`; never offers a button without it |
| `/scan` | `install` | in-app QR scanner (only `/q/<code>` links of this site) |
| `/recover` | `recovery` | recovery email link (`?token=`) |
| `/settings` | `privacy` | language, recovery, consents, "Delete my data" |
| `/privacy` | `privacy` | privacy policy (RU/EN) |

Code lives in `src/features/<slice>/`; shared state (cards store, guest events, errors, platform detection) in `src/shared/`, the shell in `src/app/`.

## Service worker

`src/service-worker.ts` is built separately (`vite.sw.config.ts`, IIFE) to `dist/service-worker.js`; in dev Vite serves the source at `/service-worker.js`. It shows push notifications, routes clicks, renews the subscription and saves the app for opening offline (`ncf-shell-<build>`): the page and every file of `dist/assets` except the QR decoder, so `vite build` must run before `vite.sw.config.ts` (`pnpm build` does both). A page load that gets no answer in 3 seconds opens the saved page. The previous build's cache is dropped only when the new one is complete. The app re-sends the subscription on every start because WebKit never fires `pushsubscriptionchange`.

## Without a connection

`src/shared/saved-cards.ts` keeps the last known cards in `localStorage` (`ncf.cards`), field by field and without personal data; `src/shared/cards-store.tsx` shows them when `GET /guest/cards` fails, the device is offline or there is no answer in 2 seconds (`stale`). Everything that shows a balance then renders `OfflineNotice`. Deleting the guest's data and an `UNAUTHENTICATED` answer erase the copy. To try it: `pnpm build && pnpm preview`, scan once, then switch the browser to offline (the dev server saves no code).

## Build and checks

```sh
pnpm --filter @nextcupfree/client test
pnpm --filter @nextcupfree/client typecheck
pnpm --filter @nextcupfree/client build
REQUIRE_OPERATOR=1 pnpm --filter @nextcupfree/client build   # release: fails while the policy operator is a placeholder
```

Production builds inject a Content Security Policy `<meta>` (`contentSecurityPolicy` in `vite.config.ts`): scripts, styles, images and connections only from the same origin, so business logos must be same-origin paths. Operator details for the privacy policy are in `src/features/privacy/operator.ts`.

Icons are generated from `public/icons/icon.svg`:

```sh
cd public/icons
for s in 180:apple-touch-icon 192:icon-192 512:icon-512 512:icon-maskable-512; do
  magick -background none icon.svg -resize ${s%%:*}x${s%%:*} -depth 8 -strip ${s##*:}.png
done
```

See [docs/architecture.md](../../docs/architecture.md).
