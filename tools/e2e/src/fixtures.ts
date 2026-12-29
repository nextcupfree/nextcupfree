// Test fixtures: a fresh server state per test, the SDK for seeding and reading what the
// server recorded (emails, notifications) through `/_test/*`, and separate browser contexts
// for guests and staff (both apps run on `localhost`, so one context would share their cookies).
// The server is the mock or, with E2E_SERVER_URL, a testmode build of another server.
import { type Browser, type BrowserContext, type Page, test as base, devices } from "@playwright/test";
import type { Body, Ok } from "@nextcupfree/sdk";
import { installPushStub } from "./push-stub.ts";
import { type Sdk, sdkOver } from "./request-fetch.ts";
import { adminUrl, guestUrl, serverUrl } from "./urls.ts";

export { expect } from "@playwright/test";

/** Reward title of the seeded Program (the mock's own example is in Russian). */
export const rewardTitle = "Free coffee";

/** The docs/protocol.md example Program: Reward at 6 Stamps, 1 welcome Stamp, at most 3 per accrual and 5 per 24 h. */
export const seededProgram: NonNullable<Body<"testCreateBusiness">["program"]> = {
  mechanic: "stamps",
  assetPack: "coffee-classic",
  counters: { stamps: { maxPerOperation: 3, maxPerDay: 5, cooldownMinutes: 0, welcome: 1, carryOver: false } },
  rewards: [{ id: "free-coffee", counter: "stamps", cost: 6, attrs: { public: { title: rewardTitle } } }],
};

export type EmailKind = "sign-in" | "sign-up" | "invite" | "guest-recovery" | "weekly";
export type Notification = Ok<"testListNotifications">["items"][number];
export type SeededBusiness = Ok<"testCreateBusiness">;
export type StaffRole = Body<"testCreateStaffSession">["role"];

export type Mock = {
  sdk: Sdk;
  /** Token of the newest email of `kind` sent to `to`. */
  emailToken(to: string, kind: EmailKind): Promise<string>;
  /** Recorded notifications, newest first. */
  notifications(customerId?: string): Promise<Notification[]>;
  /** A Business with one Location, Register and `seededProgram` unless `input` says otherwise. */
  seedBusiness(input?: Body<"testCreateBusiness">): Promise<SeededBusiness>;
  /** Seeds a Business (`input` as for `seedBusiness`, e.g. a `plan`) and signs `page`'s context in as its Owner; returns the Business and its first Register. */
  seedOwner(page: Page, input?: Body<"testCreateBusiness">): Promise<{ business: SeededBusiness; registerId: string; registerCode: string }>;
  /** Signs `context` in as a Staff member: the session cookie lands in that browser context. */
  signInStaff(context: BrowserContext, businessId: string, role: StaffRole, locationIds?: string[]): Promise<void>;
};

/** A guest's phone: Android (Pixel 7) by default; an iPhone, another browser or the installed app on request. */
export type GuestOptions = {
  device?: "Pixel 7" | "iPhone 15";
  /** Replaces the device's user agent, e.g. an in-app browser of a messenger. */
  userAgent?: string;
  /** Runs as the app installed to the Home Screen (iOS `navigator.standalone`). */
  standalone?: boolean;
};

type Fixtures = {
  mock: Mock;
  /** Opens a new guest browser (Android phone unless `options` say otherwise) with notifications allowed and push stubbed. */
  newGuest: (options?: GuestOptions) => Promise<Page>;
  /** Opens a new staff browser (desktop). */
  newStaff: () => Promise<Page>;
  guest: Page;
  staff: Page;
};

async function guestContext(browser: Browser, options: GuestOptions = {}): Promise<BrowserContext> {
  const { defaultBrowserType: _ignored, ...profile } = devices[options.device ?? "Pixel 7"];
  const context = await browser.newContext({ ...profile, ...(options.userAgent ? { userAgent: options.userAgent } : {}), locale: "en-US", baseURL: guestUrl });
  await context.grantPermissions(["notifications"], { origin: guestUrl });
  if (options.standalone) {
    await context.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true, configurable: true }));
  }
  await installPushStub(context);
  return context;
}

async function staffContext(browser: Browser): Promise<BrowserContext> {
  const { defaultBrowserType: _ignored, ...desktop } = devices["Desktop Chrome"];
  const context = await browser.newContext({ ...desktop, locale: "en-US", baseURL: adminUrl });
  // The admin adopts the Staff member's saved locale (`ru` for test sessions) unless the device has a choice:
  // the specs read English texts, so the device chooses English (the languages spec opens its own context).
  await context.addInitScript(() => {
    if (!localStorage.getItem("ncf.admin.locale")) localStorage.setItem("ncf.admin.locale", "en");
  });
  return context;
}

export const test = base.extend<Fixtures>({
  mock: [
    async ({ playwright }, use) => {
      const request = await playwright.request.newContext({ baseURL: serverUrl });
      const sdk = sdkOver(request, serverUrl);
      await sdk.testSupport.reset();
      const seedBusiness: Mock["seedBusiness"] = (input = {}) => sdk.testSupport.createBusiness({ program: seededProgram, ...input });
      const signInStaff: Mock["signInStaff"] = async (context, businessId, role, locationIds) => {
        // Through the admin app's proxy, so the cookie is set for `localhost` in this context.
        const staffSdk = sdkOver(context.request, adminUrl, "app");
        await staffSdk.testSupport.createStaffSession({ businessId, role, ...(locationIds ? { locationIds } : {}) });
      };
      await use({
        sdk,
        async emailToken(to, kind) {
          const { items } = await sdk.testSupport.emails({ to });
          const email = items.find((item) => item.kind === kind);
          if (!email) throw new Error(`no "${kind}" email was recorded for the test address`);
          if (!email.token) throw new Error(`the "${kind}" email has no token`);
          return email.token;
        },
        async notifications(customerId) {
          const { items } = await sdk.testSupport.notifications(customerId ? { customerId } : {});
          return items;
        },
        seedBusiness,
        signInStaff,
        async seedOwner(page, input) {
          const business = await seedBusiness(input);
          await signInStaff(page.context(), business.businessId, "owner");
          const register = business.locations[0];
          if (!register) throw new Error("the server seeded a Business without a Register");
          return { business, registerId: register.registerId, registerCode: register.registerCode };
        },
      });
      await request.dispose();
    },
    { auto: true },
  ],

  newGuest: async ({ browser }, use) => {
    const contexts: BrowserContext[] = [];
    await use(async (options) => {
      const context = await guestContext(browser, options);
      contexts.push(context);
      return context.newPage();
    });
    for (const context of contexts) await context.close();
  },

  newStaff: async ({ browser }, use) => {
    const contexts: BrowserContext[] = [];
    await use(async () => {
      const context = await staffContext(browser);
      contexts.push(context);
      return context.newPage();
    });
    for (const context of contexts) await context.close();
  },

  guest: async ({ newGuest }, use) => use(await newGuest()),
  staff: async ({ newStaff }, use) => use(await newStaff()),
});

/** A unique test email address (the mock rate-limits emails per address). */
export function testEmail(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}@example.test`;
}

/**
 * Collects script errors and console errors (CSP violations are console errors). HTTP error
 * statuses ("Failed to load resource", e.g. 401 before sign-in) are expected protocol answers.
 */
export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() !== "error" || message.text().startsWith("Failed to load resource:")) return;
    errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}
