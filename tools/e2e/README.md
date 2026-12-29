# @nextcupfree/e2e

Playwright end-to-end tests of the guest app and the admin app against `tools/mock-server` or a server in test mode: Scan → Accrual → Push-ready → Redemption → Redemption confirmation, plus staff and guest flows around it.

## Run

```sh
pnpm --filter @nextcupfree/e2e exec playwright install chromium   # once
pnpm e2e                                                          # build the apps, start everything, run all specs
```

`pnpm e2e` starts four servers and stops them at the end:

| What | Address | How |
|---|---|---|
| Mock server | `http://127.0.0.1:4110` | `node src/main.ts` with `MOCK_GUEST_APP_URL` and `MOCK_ADMIN_APP_URL` pointing at the previews |
| Guest app | `http://localhost:4173` | production build + `vite preview` |
| Admin app | `http://localhost:4174` | production build (`GUEST_APP_URL=http://localhost:4173`) + `vite preview` |
| Live demo | `http://localhost:4175` | production build + `vite preview`; talks to no server |

The tests run against production builds, so the build-time Content Security Policy and the built service worker are part of every run. The mock uses port 4110, not 4010, so a mock you are running for development does not get in the way. Open the apps as `localhost`, not `127.0.0.1`: the mock checks the `Origin` of mutations.

Useful variants:

```sh
E2E_SKIP_BUILD=1 pnpm e2e            # reuse the existing dist/ folders (after a first full run)
pnpm e2e --ui                        # Playwright UI mode
pnpm e2e --headed -g "Cashier"       # watch one test
CI=1 pnpm e2e                        # CI settings: one retry, GitHub annotations
```

## Against a server

The same specs run against any server that implements the protocol, in its test mode (`/api/v1/_test/*`). Start the server yourself, then:

```sh
E2E_SERVER_URL=http://127.0.0.1:18080 pnpm e2e:server
```

With `E2E_SERVER_URL` set the mock is not started: both previews proxy `/api` to that address and the fixtures call its test support there. The server needs:

- a test-mode build with a fresh database;
- allowed origins `http://localhost:4173` and `http://localhost:4174`, guest app URL `http://localhost:4173`, admin app URL `http://localhost:4174`;
- push endpoints on the host `push.invalid` accepted (the push stub subscribes there);
- rate limits off: every request comes through a preview proxy from `127.0.0.1`;
- session cookies without `Secure` (plain `http://localhost`);
- the WebAuthn RP ID taken from the request origin (`localhost`).

Specs tagged `@mock-only` open pages only the mock has (`/_dev/*`: the simulated Social providers, payment page and Wallet files) and are skipped against a server; every other spec runs on both targets.

The browser is the full Chromium in the new headless mode (`channel: "chromium"`): the default headless shell reports notification permission as denied. Guests use the Pixel 7 profile, staff use a desktop profile, both in English (`en-US`).

## What is real and what is faked

Everything goes through the real UI of both apps and the mock's protocol endpoints. One thing is faked: Chromium under Playwright has no push service, so `src/push-stub.ts` replaces `PushManager.subscribe()` and `getSubscription()` in the page with a fake `PushSubscription`. The permission check, the service worker, the Marketing consent checkbox and `POST /guest/push-subscriptions` stay real. The mock (or the server in test mode) records notifications instead of sending them; a test "taps" one by opening the URL the service worker would open for it (`src/notifications.ts`, built from `/_test/notifications` with the click rules of `apps/client/src/sw/notifications.ts`).

Test data comes from the mock's test support (`/_test/*`) through `@nextcupfree/sdk`: `src/fixtures.ts` resets the target before every test, seeds Businesses and staff sessions, and reads the emails and notifications the mock recorded. Guests and staff always get separate browser contexts, because both apps run on `localhost` and would otherwise share cookies.

Other fakes, each limited to what the browser under test cannot do:

- **Passkeys** (`src/webauthn.ts`): Chromium's virtual authenticator over CDP; "a new phone" gets the credential copied into its own authenticator.
- **Camera** (`src/camera.ts`): `getUserMedia` returns a canvas stream showing a QR code; `BarcodeDetector` is removed, so the app decodes it with jsQR.
- **Install**: an iPhone user agent in Chromium for the Home Screen flow (the installed app is a fresh context with `navigator.standalone`), and a synthetic `beforeinstallprompt` for Android.

## Specs

| Spec | Covers |
|---|---|
| `smoke.spec.ts` | both builds render without script errors or CSP violations |
| `golden-path.spec.ts` | Owner sign-up, Location, Register, QR print page, Program; guest scan, notifications; Accrual to the Reward; Redemption confirmed from the notification; Operation log |
| `print-kit.spec.ts` | every item of the print kit in every language is one A4 page with nothing cut off; its QR code decodes to the Register link; the preview fits a phone |
| `demo.spec.ts` | the live demo in all five languages and on an iPhone, from the scan to the confirmed Redemption, without CSP violations or requests outside the page; "Start over" and changing the language |
| `push-required.spec.ts` | "Redeem" stays disabled until the guest turns notifications on (ADR-0002) |
| `redemption-resend-cancel.spec.ts` | "Send again", cancel by staff, expiry after 5 minutes |
| `cashier-invite.spec.ts` | invite → Cashier sign-in → Cashier navigation and Accrual |
| `guest-code.spec.ts` | Guest code shown to the camera, entered by hand; unknown code |
| `card-recovery.spec.ts` | link a recovery email, restore the card on a new device |
| `broadcast.spec.ts` | the Owner (plan with `broadcasts`) writes and sends a broadcast to all customers at noon Moscow time; the guest taps it and lands on the card |
| `reminders.spec.ts` | the Owner (plan with `reminders`) turns "Reward is waiting" on; a day later the guest with a full card gets the Reminder, taps it and lands on the card; Statistics counts it |
| `reports.spec.ts` | after a scan and an Accrual the Statistics page shows customers, subscribers, visits, Stamps, busiest days and the guest among top guests |
| `guest-card-extras.spec.ts` | the Owner sets the promo banner and review link; the guest sees the banner, gets the review prompt after an Accrual, closes it and is not asked again |
| `plan.spec.ts` | a free Owner sees Broadcasts locked, starts the 14-day Trial on the Plan page and sends a broadcast; 15 days later Broadcasts are locked again and the Plan page says the Trial ended, without the start button |
| `card-imports.spec.ts` | the Owner uploads a CSV file with a wrong row (marked, sending off), then the good file, downloads the file with Claim links; the guest opens one and gets 4 Stamps; the list shows it claimed; the same link opens the same card again |
| `bag-codes.spec.ts` | the Owner issues a sheet of 12 Bag codes (leaving without printing asks first); a new guest uses the first one, read back from the QR picture, and gets the welcome Stamp and 1 more; using it again changes nothing, another guest is refused; the Owner cancels the batch and the second code stops working; the scanner inside the guest app takes a printed code; every sheet is one A4 page in five languages with nothing cut off |
| `packs.spec.ts` | the Owner puts a Prepaid pack on sale; the register records the sale, writes servings off without a confirmation and undoes a write-off, the guest's card follows; a write-off without a recent Scan is refused; the Owner records a refund; a guest is warned about paid servings before deleting the data |
| `passkeys.spec.ts` | the Owner adds a passkey, signs out and signs in with it; a guest saves the card with a passkey and restores it on a new phone |
| `install.spec.ts` | iPhone: install steps instead of notifications, the manifest with the Install link, the installed app claims the cards and turns notifications on; Android: "Install the app" calls the install prompt; in-app browsers of messengers ask to open the page in a browser |
| `privacy.spec.ts` | My cards across Businesses, latest visit first; unsubscribing from a Business disables "Redeem"; deleting the guest's data keeps the operations without them; the privacy policy page |
| `program-settings.spec.ts` | welcome Stamps, carry-over, the pause between Accruals and the Asset pack set in the editor reach the guest card and the register; a Program restricted to one Location goes back to all Locations |
| `points.spec.ts` | a points Program: cashback from a bill, a points discount, the expiry in the Operation log |
| `tiers.spec.ts` | the Owner turns on tiers; a regular guest gets the Tier bonus with an Accrual |
| `happy-hours.spec.ts` | an Accrual during happy hours gets the bonus |
| `birthday.spec.ts` | the guest sets a birthday, gets a greeting and the gift with a purchase |
| `guest-name.spec.ts` | the Owner sets a birthday discount with a text; the guest enters a name and a birthday in one window; the cashier sees the name and the discount on the gift days; the guest deletes the name |
| `referrals.spec.ts` | a guest invites a friend; both get their bonus after the friend's first purchase |
| `partners.spec.ts` | a guest takes a card at a partner and gets the partner bonus with the first purchase |
| `surveys.spec.ts` | the guest answers a survey and gets its reward; the Owner invites another guest by push |
| `feedback.spec.ts` | a guest sends feedback after an Accrual; the Owner reads it; a low rating with a reason is resolved with a note and counted in the statistics; the free plan locks the comparison of Locations and Cashiers |
| `report-builder.spec.ts` | the Owner builds, saves, edits, deletes and exports a report |
| `languages.spec.ts` | the guest app in German and Uzbek; the admin in Kazakh, with the sign-in email in Kazakh |
| `kk-uz-formats.spec.ts` | a points card in Uzbek, then the Register page, Operation log, Statistics and Plan page in Kazakh show dates, weekdays and numbers in the language, not Chromium's substitutes |
| `social.spec.ts` `@mock-only` | Social sign-in for guests and Owners with the simulated providers |
| `plan-payment.spec.ts` `@mock-only` | a paid month opens the paid plan; a declined payment changes nothing |
| `wallet.spec.ts` `@mock-only` | the guest adds the card to Wallet; the cashier finds them by its code |
| `branding.spec.ts` | with the `branding` plan feature the Owner uploads a logo, sets a brand color and a custom filled-stamp image; the guest card shows them, has no service mark and the business name as the tab title. A free business keeps the service mark, the built-in pack and a locked Branding section |

Not covered here: installing to the Home Screen in real Safari, Chrome's own install sheet, and real push delivery through a push service. Check them on real devices before a release.

## Fixtures

`assets/` holds small PNG files the specs upload (`logo.png` 256 × 256, `stamp-filled.png` 64 × 64).

## Failures

Traces and screenshots of failed tests go to `test-results/`; the HTML report to `playwright-report/` (both git-ignored):

```sh
pnpm --filter @nextcupfree/e2e exec playwright show-trace test-results/<test>/trace.zip
pnpm --filter @nextcupfree/e2e exec playwright show-report
```

CI runs the suite in the `e2e` job of `.github/workflows/ci.yml` (read-only token, no secrets); a failure is visible in the job log.
