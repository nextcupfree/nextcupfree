# @nextcupfree/e2e

Playwright end-to-end tests of the guest app and the admin app against `tools/mock-server`: Scan → Accrual → Push-ready → Redemption → Redemption confirmation, plus staff and guest flows around it.

## Run

```sh
pnpm --filter @nextcupfree/e2e exec playwright install chromium   # once
pnpm e2e                                                          # build both apps, start everything, run all specs
```

`pnpm e2e` starts three servers and stops them at the end:

| What | Address | How |
|---|---|---|
| Mock server | `http://127.0.0.1:4110` | `node src/main.ts` with `MOCK_GUEST_APP_URL` and `MOCK_ADMIN_APP_URL` pointing at the previews |
| Guest app | `http://localhost:4173` | production build + `vite preview` |
| Admin app | `http://localhost:4174` | production build (`GUEST_APP_URL=http://localhost:4173`) + `vite preview` |

The tests run against production builds, so the build-time Content Security Policy and the built service worker are part of every run. The mock uses port 4110, not 4010, so a mock you are running for development does not get in the way. Open the apps as `localhost`, not `127.0.0.1`: the mock checks the `Origin` of mutations.

Useful variants:

```sh
E2E_SKIP_BUILD=1 pnpm e2e            # reuse the existing dist/ folders (after a first full run)
pnpm e2e --ui                        # Playwright UI mode
pnpm e2e --headed -g "Cashier"       # watch one test
CI=1 pnpm e2e                        # CI settings: one retry, GitHub annotations
```

The browser is the full Chromium in the new headless mode (`channel: "chromium"`): the default headless shell reports notification permission as denied. Guests use the Pixel 7 profile, staff use a desktop profile, both in English (`en-US`).

## What is real and what is faked

Everything goes through the real UI of both apps and the mock's protocol endpoints. One thing is faked: Chromium under Playwright has no push service, so `src/push-stub.ts` replaces `PushManager.subscribe()` and `getSubscription()` in the page with a fake `PushSubscription`. The permission check, the service worker, the Marketing consent checkbox and `POST /guest/push-subscriptions` stay real. The mock records notifications instead of sending them; a test "taps" a notification the way a person does by hand: it opens `/_dev/push` and follows the newest "Tap" link.

Test data comes from the mock's test support (`/_test/*`) through `@nextcupfree/sdk`: `src/fixtures.ts` resets the mock before every test, seeds Businesses and staff sessions, and reads the emails and notifications the mock recorded. Guests and staff always get separate browser contexts, because both apps run on `localhost` and would otherwise share cookies.

## Specs

| Spec | Covers |
|---|---|
| `smoke.spec.ts` | both builds render without script errors or CSP violations |
| `golden-path.spec.ts` | Owner sign-up, Location, Register, QR print page, Program; guest scan, notifications; Accrual to the Reward; Redemption confirmed from the notification; Operation log |
| `push-required.spec.ts` | "Redeem" stays disabled until the guest turns notifications on (ADR-0002) |
| `redemption-resend-cancel.spec.ts` | "Send again", cancel by staff, expiry after 5 minutes |
| `cashier-invite.spec.ts` | invite → Cashier sign-in → Cashier navigation and Accrual |
| `guest-code.spec.ts` | Guest code entered by hand; unknown code |
| `card-recovery.spec.ts` | link a recovery email, restore the card on a new device |
| `broadcast.spec.ts` | the Owner (plan with `broadcasts`) writes and sends a broadcast to all customers at noon Moscow time; the guest taps it and lands on the card |
| `reminders.spec.ts` | the Owner (plan with `reminders`) turns "Reward is waiting" on; a day later the guest with a full card gets the Reminder, taps it and lands on the card; Statistics counts it |
| `reports.spec.ts` | after a scan and an Accrual the Statistics page shows customers, subscribers, visits, Stamps, busiest days and the guest among top guests |
| `guest-card-extras.spec.ts` | the Owner sets the promo banner and review link; the guest sees the banner, gets the review prompt after an Accrual, closes it and is not asked again |
| `plan.spec.ts` | a free Owner sees Broadcasts locked, starts the 14-day Trial on the Plan page and sends a broadcast; 15 days later Broadcasts are locked again and the Plan page says the Trial ended, without the start button |
| `card-imports.spec.ts` | the Owner uploads a CSV file with a wrong row (marked, sending off), then the good file, downloads the file with Claim links; the guest opens one and gets 4 Stamps; the list shows it claimed; the same link opens the same card again |
| `branding.spec.ts` | with the `branding` plan feature the Owner uploads a logo, sets a brand color and a custom filled-stamp image; the guest card shows them, has no service mark and the business name as the tab title. A free business keeps the service mark, the built-in pack and a locked Branding section |

Not covered here: the iOS install flow and Install link (ADR-0008) with its branded manifest, and real push delivery. Check them on real devices before a release.

## Fixtures

`assets/` holds small PNG files the specs upload (`logo.png` 256 × 256, `stamp-filled.png` 64 × 64).

## Failures

Traces and screenshots of failed tests go to `test-results/`; the HTML report to `playwright-report/` (both git-ignored):

```sh
pnpm --filter @nextcupfree/e2e exec playwright show-trace test-results/<test>/trace.zip
pnpm --filter @nextcupfree/e2e exec playwright show-report
```

CI runs the suite in the `e2e` job of `.github/workflows/ci.yml` (read-only token, no secrets); a failure is visible in the job log.
