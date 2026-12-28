// The guest's card without a connection (roadmap "Card without a connection"): after one Scan the app opens
// offline and shows the last known balance, marked as such; the fresh one comes back with the connection;
// "Delete my data" erases the saved copy too.
import type { Page } from "@playwright/test";
import { accrue, openCustomer, openRegister } from "../src/admin.ts";
import { expect, test } from "../src/fixtures.ts";
import { openDetails, scan, stamps } from "../src/guest.ts";

const savedCards = (page: Page) => page.evaluate(() => localStorage.getItem("ncf.cards"));
const notice = (page: Page) => page.getByText(/No connection to the service\. Balance as of /);

/** The service worker has saved the app and serves this page. */
async function appSaved(page: Page): Promise<void> {
  await page.waitForFunction(async () => {
    await navigator.serviceWorker.ready;
    return navigator.serviceWorker.controller !== null && (await caches.match("/")) !== undefined;
  });
}

/** Leaves only what the service worker saved. */
async function clearBrowserCache(page: Page): Promise<void> {
  const session = await page.context().newCDPSession(page);
  await session.send("Network.clearBrowserCache");
  await session.detach();
}

test("the last known card opens without a connection and catches up with it", async ({ mock, staff, guest }) => {
  const { businessId, registerId, registerCode } = await mock.seedOwner(staff).then(({ business, ...rest }) => ({ ...rest, businessId: business.businessId }));
  await openRegister(staff, registerId);
  const { marker } = await scan(guest, registerCode);
  const details = await openDetails(guest, "Add your name");
  await details.getByLabel("Name", { exact: true }).fill("Anna");
  await details.getByRole("checkbox", { name: /processing of my name/ }).check();
  await details.getByRole("button", { name: "Save" }).click();
  await expect(details).toBeHidden();
  await appSaved(guest);
  expect(await savedCards(guest)).toContain(marker);
  expect(await savedCards(guest)).not.toContain("Anna");

  await guest.context().setOffline(true);
  await expect(notice(guest), "an open card gets the notice at once").toBeVisible();
  await guest.goto(`/cards/${businessId}`);
  await expect(notice(guest)).toBeVisible();
  await expect(stamps(guest, 1)).toBeVisible();
  await expect(guest.getByText(marker)).toBeVisible();
  await expect(guest.getByRole("button", { name: "Show my code" })).toHaveCount(0);
  await guest.goto("/");
  await expect(notice(guest)).toBeVisible();
  await guest.getByRole("main").getByRole("listitem").getByRole("link").click();
  await expect(stamps(guest, 1)).toBeVisible();

  // The Cashier still has the guest's Scan in the feed.
  await openCustomer(staff, marker);
  await accrue(staff, 2);
  await expect(stamps(guest, 1)).toBeVisible();

  await guest.context().setOffline(false);
  await expect(stamps(guest, 3)).toBeVisible();
  await expect(notice(guest)).toHaveCount(0);
  await expect(guest.getByRole("button", { name: "Show my code" })).toBeVisible();
});

test("settings and the policy open without a connection and without the browser's own cache", async ({ mock, guest }) => {
  const business = await mock.seedBusiness();
  await scan(guest, business.locations[0]?.registerCode ?? "");
  await appSaved(guest);
  await clearBrowserCache(guest);
  await guest.context().setOffline(true);
  await guest.goto("/settings");
  await expect(guest.getByRole("button", { name: "Delete my data" })).toBeVisible();
  await guest.goto("/privacy");
  await expect(guest.getByText(/^A copy of your cards on your device/)).toBeVisible();
});

test("a page load that hangs opens the saved app and card", async ({ mock, guest }) => {
  const business = await mock.seedBusiness();
  await scan(guest, business.locations[0]?.registerCode ?? "");
  await appSaved(guest);
  await clearBrowserCache(guest);
  let release = (): void => undefined;
  const held = new Promise<void>((resolve) => (release = resolve));
  let pageLoads = 0;
  await guest.context().route("**/*", async (route) => {
    if (new URL(route.request().url()).pathname.startsWith("/cards/")) pageLoads += 1;
    await held;
    await route.abort();
  });
  await guest.goto(`/cards/${business.businessId}`, { waitUntil: "commit" });
  await expect(stamps(guest, 1)).toBeVisible();
  await expect(notice(guest)).toBeVisible();
  expect(pageLoads, "the page itself was asked from the network and hung").toBeGreaterThan(0);
  release();
});

test("a server that does not answer does not leave the guest with a spinner", async ({ mock, guest }) => {
  const business = await mock.seedBusiness();
  await scan(guest, business.locations[0]?.registerCode ?? "");
  await appSaved(guest);
  let release = (): void => undefined;
  const held = new Promise<void>((resolve) => (release = resolve));
  await guest.context().route("**/api/v1/guest/cards", async (route) => {
    await held;
    await route.continue();
  });
  await guest.goto(`/cards/${business.businessId}`);
  await expect(notice(guest)).toBeVisible();
  await expect(stamps(guest, 1)).toBeVisible();
  release();
  await expect(notice(guest)).toHaveCount(0);
  await expect(stamps(guest, 1)).toBeVisible();
});

test("deleting the data erases the saved card on this device", async ({ mock, guest }) => {
  const business = await mock.seedBusiness();
  const { marker } = await scan(guest, business.locations[0]?.registerCode ?? "");
  await appSaved(guest);
  const otherTab = await guest.context().newPage();
  await otherTab.goto("/");
  await expect(otherTab.getByText(marker)).toBeVisible();

  await guest.goto("/settings");
  await guest.getByRole("button", { name: "Delete my data" }).click();
  await guest.getByRole("button", { name: "Yes, delete" }).click();
  await expect(guest.getByText("Your data has been deleted.")).toBeVisible();
  await expect(otherTab.getByText(marker), "the other open tab forgets the card too").toHaveCount(0);
  expect(await savedCards(guest)).toBeNull();

  await guest.context().setOffline(true);
  await guest.goto(`/cards/${business.businessId}`);
  await expect(guest.getByRole("alert")).toBeVisible();
  await expect(guest.getByText(marker)).toHaveCount(0);
});
