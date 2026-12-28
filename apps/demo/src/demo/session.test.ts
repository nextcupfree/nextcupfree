import type { NotificationPayload } from "@nextcupfree/mock-server/browser";
import { createClient } from "@nextcupfree/sdk";
import { locales } from "@nextcupfree/ui";
import { afterEach, expect, it, vi } from "vitest";
import { demoMessages } from "./messages.ts";
import { startSession, type DemoSession } from "./session.ts";
import { currentStep, type StepId, stepIds } from "./steps.ts";

const origin = "https://demo.test";
let session: DemoSession | undefined;
afterEach(() => session?.close());

it.each(locales)("goes through all steps in order, with the shop's texts in %s", async (locale) => {
  const done = new Set<StepId>();
  const notifications: (NotificationPayload | null)[] = [];
  session = await startSession(locale, { onStep: (step) => done.add(step), onNotification: (n) => notifications.push(n) }, origin);
  const connect = (fetch: typeof globalThis.fetch) => createClient({ baseUrl: `${origin}/api/v1`, fetch, retries: 0 });
  const guest = connect(session.phoneFetch);
  const cashier = connect(session.registerFetch);
  const registerId = session.registerPath.split("/").pop()!;

  expect((await cashier.auth.session()).staff).toMatchObject({ role: "cashier", displayName: demoMessages[locale]["shop.cashier"], locale });
  expect(currentStep(done)).toBe("scan");
  const { customer, business } = await guest.guest.scan({ registerCode: session.scanPath.split("/").pop()! });
  expect(business.name).toBe(demoMessages[locale]["shop.name"]);
  expect(currentStep(done)).toBe("stamps");

  const programId = Object.keys(customer.balances)[0]!;
  const accrue = (amount: number) => cashier.commands.accrualCreate({ registerId, customerId: customer.id, programId, counter: "stamps", amount });
  await accrue(3);
  await accrue(1);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(currentStep(done)).toBe("stamps");
  await accrue(3);
  await vi.waitFor(() => expect(currentStep(done)).toBe("push"));

  await guest.guest.subscribePush({ subscription: { endpoint: "https://push.invalid/1", expirationTime: null, keys: { p256dh: "a", auth: "b" } }, consent: { businessId: business.id, textVersion: "t" } });
  expect(currentStep(done)).toBe("redeem");
  const { redemption } = await cashier.commands.redemptionRequest({ registerId, customerId: customer.id, programId, rewardId: "reward-1" });
  expect(currentStep(done)).toBe("confirm");
  const shown = notifications.at(-1);
  expect(`${shown?.title} ${shown?.body}`).toContain(demoMessages[locale]["shop.reward"]);
  await guest.guest.confirmRedemption(redemption.id, { token: shown!.confirmToken! });
  expect(currentStep(done)).toBeUndefined();
  expect([...done]).toEqual([...stepIds]);
  expect(notifications.at(-1)).toBeNull();
});
