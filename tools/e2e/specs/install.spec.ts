// Installing the guest app (roadmap "Guest app (MVP)"): the iOS Home Screen flow with the Install
// link (ADR-0008), Android's install prompt, and in-app browsers of messengers. Chromium stands in
// for Safari with an iPhone profile; a real iPhone check stays a manual pre-release step.
import { accrue, openCustomer, openRegister } from "../src/admin.ts";
import { expect, test } from "../src/fixtures.ts";
import { scan, stamps, turnOnNotifications } from "../src/guest.ts";
import { guestUrl } from "../src/urls.ts";

const ua = {
  telegramAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Telegram-Android/11.5.3 (Google Pixel 7; Android 14; SDK 34; HIGH)",
  androidWebView: "Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36",
};

test("an iPhone guest installs the app and the cards move into it", async ({ mock, staff, newGuest }) => {
  const { business, registerId, registerCode } = await mock.seedOwner(staff);
  await openRegister(staff, registerId);
  const safari = await newGuest({ device: "iPhone 15" });
  const { marker } = await scan(safari, registerCode);
  await openCustomer(staff, marker);
  await accrue(staff, 2);
  await expect(stamps(safari, 3)).toBeVisible();

  // Safari: install steps instead of notifications, and the hint for a guest who installed before.
  await expect(safari.getByRole("heading", { name: "Add the app to your Home Screen" })).toBeVisible();
  await expect(safari.getByRole("button", { name: /^(I agree|Turn on notifications)$/ })).toHaveCount(0);
  await expect(safari.getByText(/Already installed the app\?/)).toBeVisible();
  await safari.getByRole("button", { name: "Got it" }).click();
  await expect(safari.getByText(/Already installed the app\?/)).toHaveCount(0);

  // The page's manifest carries this guest's Install link in its start_url.
  const manifest = safari.locator("link#ncf-manifest");
  await expect(manifest).toHaveAttribute("href", /\/api\/v1\//);
  const href = (await manifest.getAttribute("href")) ?? "";
  const response = await safari.request.get(new URL(href, guestUrl).href);
  expect(response.ok()).toBe(true);
  const startUrl = ((await response.json()) as { start_url?: string }).start_url ?? "";
  expect(startUrl).toMatch(/[?&]install=/);

  // The installed app has its own storage: its first launch claims the Install link.
  const app = await newGuest({ device: "iPhone 15", standalone: true });
  await app.goto(new URL(startUrl, guestUrl).href);
  await app.waitForURL((url) => url.pathname === "/" && !url.search.includes("install="));
  const card = app.locator(`a[href="/cards/${business.businessId}"]`);
  await expect(card.getByRole("progressbar", { name: "3 of 6 stamps" })).toBeVisible();

  // Inside the installed app notifications work and no install hint is shown.
  await card.click();
  await expect(stamps(app, 3)).toBeVisible();
  await expect(app.getByRole("heading", { name: "Add the app to your Home Screen" })).toHaveCount(0);
  await turnOnNotifications(app);
});

test("Android offers to install the app from My cards", async ({ guest }) => {
  await guest.goto("/");
  await expect(guest.getByRole("heading", { name: "My cards" })).toBeVisible();
  await expect(guest.getByRole("button", { name: "Install the app" })).toHaveCount(0);
  // Chrome's own install sheet cannot be driven here: the page gets the event Chrome would fire.
  await guest.evaluate(() => {
    const state = window as unknown as { e2ePrompts: number };
    state.e2ePrompts = 0;
    const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt: async () => {
        state.e2ePrompts += 1;
      },
      userChoice: Promise.resolve({ outcome: "accepted" as const }),
    });
    window.dispatchEvent(event);
  });
  await guest.getByRole("button", { name: "Install the app" }).click();
  expect(await guest.evaluate(() => (window as unknown as { e2ePrompts: number }).e2ePrompts)).toBe(1);
  await expect(guest.getByRole("button", { name: "Install the app" })).toHaveCount(0);
});

test("a messenger's in-app browser asks to open the page in Chrome", async ({ mock, newGuest }) => {
  const { locations } = await mock.seedBusiness();
  const telegram = await newGuest({ userAgent: ua.telegramAndroid });
  await telegram.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: guestUrl });
  await scan(telegram, locations[0]?.registerCode ?? "");
  const banner = telegram.getByText("Open this page in Chrome");
  await expect(banner).toBeVisible();
  await expect(telegram.getByRole("checkbox", { name: /offers and news/ })).toHaveCount(0);
  await telegram.getByRole("button", { name: "Copy link" }).click();
  await expect(telegram.getByRole("button", { name: "Link copied" })).toBeVisible();
  expect(await telegram.evaluate(() => navigator.clipboard.readText())).toContain("/cards/");

  const webView = await newGuest({ userAgent: ua.androidWebView });
  await webView.goto("/");
  await expect(webView.getByText("Open this page in Chrome")).toBeVisible();
});
