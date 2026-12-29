# @nextcupfree/admin

Owner and Cashier PWA served at `admin.nextcupfree.com`: sign-in by email link or passkey, the Register page with the live Scan feed (accrual, redemption, Guest code lookup, Owner's balance correction), Business setup (Locations, Registers, QR printing), Programs, Cashier invites, Broadcasts with Segments and the Operation log. Talks to the server only through `@nextcupfree/sdk` (`/api/v1`, same origin).

## Run against the mock server

```sh
pnpm --filter @nextcupfree/mock-server start   # http://127.0.0.1:4010
pnpm --filter @nextcupfree/admin dev           # http://localhost:5174
pnpm --filter @nextcupfree/client dev          # guest app, http://localhost:5173
```

The dev server proxies `/api` and `/_dev` to `MOCK_URL` (default `http://127.0.0.1:4010`). The mock sends no email: `http://127.0.0.1:4010/_dev/emails` lists the emails it would send, and "Open link" opens the sign-in or invite link in the admin app.

A full pass by hand:

1. `/sign-up` → enter a business name and email → open the link from `/_dev/emails`.
2. A new Owner lands on `/quick-start`: pick a type of business → "Create" → scan the code (or "Open the card on this device") → "+1". To do the same by hand, choose "Set up by hand" and go on with steps 3–5.
3. `/setup` → add a Location and a Register → "Print QR" opens `/registers/<id>/print`.
4. `/programs/new` → set the reward → save.
5. Open the Register page, scan the printed QR code with the guest app (or open `http://localhost:5173/q/<registerCode>`), turn on notifications on the guest card.
6. The scan appears in the feed → select it → "+1" until the reward is reached → "Redeem".
7. `http://127.0.0.1:4010/_dev/push` → "Tap" → confirm in the guest app → the Register page shows ✅.

Broadcasts by hand (after step 5, with the guest's notifications on):

1. `/broadcasts` → "New broadcast" → title and text, segment "All customers" → "Save draft" → "Send" → confirm. Between 22:00 and 09:00 Moscow time nothing goes out until 09:00: move the mock clock with `POST /api/v1/_test/clock` if needed.
2. "All broadcasts" → "Reload": the broadcast is "Sent", "1 of 1 delivered".
3. `http://127.0.0.1:4010/_dev/push` → "Tap" on the broadcast → the guest card opens (or the broadcast's link).
4. With "Add a bonus" on, the guest card shows "A bonus for you" and the next accrual adds it.
4. `/segments` → "New segment" → "Not visited for a while": on the free plan it carries 🔒 and a send to it is refused with a plan notice.

The Playwright E2E suite runs this pass and more automatically: `pnpm e2e` ([tools/e2e](../../tools/e2e/README.md)).

## Routes

| Path | Slice | Who | What |
|---|---|---|---|
| `/sign-in` | `auth` | anyone | email link (`?token=` is verified once and removed from the URL) or passkey |
| `/sign-up` | `auth` | anyone | new Business and its Owner |
| `/invite/:token` | `auth` | anyone | accept a staff invite |
| `/` | `app` | staff | remembered Register, else `/registers` (an Owner without Locations goes to `/quick-start`) |
| `/registers` | `registers` | staff | Register picker by Location |
| `/registers/:registerId` | `scan-feed`, `accrual`, `redemption`, `guest-code`, `adjustment`, `packs` | staff | Scan feed and the selected Customer (`?customer=`) |
| `/unsubscribe` | `weekly-email` | anyone | the link of a Weekly email (`?token=`): the button turns the email off without signing in |
| `/account` | `account` | staff | profile, passkeys, an Owner's Weekly email switch, language (also saved as the own Staff `locale`), sign out |
| `/operations` | `operations` | staff | Operation log |
| `/quick-start` | `quick-start` | Owner | from a Program template to the test Scan and the first Accrual; the step follows from the data, nothing is stored |
| `/setup` | `business` | Owner | Business name, Locations, Registers, quotas |
| `/registers/:registerId/print` | `business` | Owner | the print kit with the Register code: code sheet, table tent, stickers, takeaway insert, Cashier phrase; own print language |
| `/programs`, `/programs/new`, `/programs/:programId` | `programs` | Owner | Programs and the editor with a preview |
| `/staff` | `staff` | Owner | Staff members and invites |
| `/broadcasts`, `/broadcasts/new`, `/broadcasts/:broadcastId` | `broadcasts` | Owner | Broadcasts: draft, send (confirmation, plan limits, quiet hours), cancel a queued one, delivery counts |
| `/segments`, `/segments/new`, `/segments/:segmentId` | `segments` | Owner | Segments from presets (all, visited recently, not visited for a while, new); 🔒 for conditions not on the plan |
| `/feedback` | `feedback` | Owner | Feedback from guests: filters in the URL, mark resolved, the Owner's note, the own setting of low-rating emails |
| `/feedback/stats` | `feedback` | Owner | Feedback statistics by period and Location; 🔒 comparison of Locations and Cashiers |
| `/packs` | `packs` | Owner | Prepaid packs: Pack types on sale, totals of a period, sold packs and refunds; selling and writing off are in the Customer panel |
| `/reports`, `/reports/builder`, `/reports/builder/:reportId` | `reports` | Owner | Report cards from `packages/reports`, the report builder and saved reports |
| `/reports/accruals` | `accrual-control` | Owner | Accrual signals: many Accruals to one guest, Accruals without a recent Scan |
| `/reports/came-back` | `came-back` | Owner | Guests who came back after a Broadcast or a Reminder, with their receipts, for 30 or 90 days |

Code lives in `src/features/<slice>/` (each slice exports its pages from `index.ts`); shared helpers in `src/shared/`, the shell (session, guards, layout, router) in `src/app/`. Owner pages load lazily. The device remembers its Register in `localStorage` (`ncf.admin.registerId`); signing out forgets it.

Some glue is copied from `apps/client` (error mapping, WebAuthn helpers, update banner, meta context): each copy starts with a `Mirrors apps/client/src/<path>` comment, keep the two in sync.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `MOCK_URL` | `http://127.0.0.1:4010` | where the dev server proxies `/api` and `/_dev` |
| `GUEST_APP_URL` | `https://nextcupfree.com` (build), `http://localhost:5173` (dev) | base of the Register QR link `<GUEST_APP_URL>/q/<code>` |

## Build and checks

```sh
pnpm --filter @nextcupfree/admin test
pnpm --filter @nextcupfree/admin typecheck
pnpm --filter @nextcupfree/admin build
```

The app is installable (web app manifest and icons) but has no service worker: the Register page needs the network anyway. Production builds inject the same Content Security Policy `<meta>` as the guest app (`contentSecurityPolicy` in `vite.config.ts`): scripts, styles, images and connections only from the same origin.

See [docs/architecture.md](../../docs/architecture.md).
