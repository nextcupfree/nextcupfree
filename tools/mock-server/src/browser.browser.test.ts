// The in-browser mock through the SDK, as the demo uses it.
import { createClient, ProtocolError, type Client } from "@nextcupfree/sdk";
import { generateVapidPublicKey } from "#runtime";
import { afterEach, describe, expect, it } from "vitest";
import { type BrowserMock, createBrowserMock } from "./browser.ts";

const origin = "https://demo.test";
const subscription = { endpoint: "https://push.invalid/1", expirationTime: null, keys: { p256dh: "BLG7", auth: "Wq69" } };
const reward = { id: "coffee", counter: "stamps", cost: 3 };
const program = {
  mechanic: "stamps",
  counters: { stamps: { maxPerOperation: 3, maxPerDay: 2, cooldownMinutes: 0, welcome: 1, carryOver: true } },
  rewards: [reward],
};

let mock: BrowserMock;
afterEach(() => mock.close());

const client = (): Client => createClient({ baseUrl: `${origin}/api/v1`, fetch: mock.createFetch(), retries: 0 });
const codeOf = (p: Promise<unknown>) => p.then(() => "ok", (e: unknown) => (e instanceof ProtocolError ? e.code : String(e)));

async function open() {
  mock = createBrowserMock({ origin });
  const staff = client();
  const guest = client();
  const business = await staff.testSupport.createBusiness({ name: "Demo", locations: 1, program });
  await staff.testSupport.createStaffSession({ businessId: business.businessId, role: "cashier" });
  const register = business.locations[0]!;
  const scan = await guest.guest.scan({ registerCode: register.registerCode });
  const accrue = (amount: number) =>
    staff.commands.accrualCreate({ registerId: register.registerId, customerId: scan.customer.id, programId: business.programId, counter: "stamps", amount });
  const redeem = () => staff.commands.redemptionRequest({ registerId: register.registerId, customerId: scan.customer.id, programId: business.programId, rewardId: reward.id });
  const subscribe = () => guest.guest.subscribePush({ subscription, consent: { businessId: business.businessId, textVersion: "test" } });
  return { staff, guest, business, register, scan, accrue, redeem, subscribe };
}

describe("in-browser mock", () => {
  it("runs without the Node modules", async () => {
    const { guest } = await open();
    expect(generateVapidPublicKey()).toBe(generateVapidPublicKey());
    expect((await guest.meta()).walletProviders).toBeUndefined();
  });

  it("goes from the scan to the confirmed Redemption", async () => {
    const { guest, accrue, redeem, subscribe } = await open();
    const notifications: string[] = [];
    const requests: string[] = [];
    mock.onRequest((operationId) => requests.push(operationId));
    let token = "";
    mock.onNotification((n) => {
      notifications.push(n.kind);
      token = n.confirmToken ?? "";
    });
    await accrue(2);
    expect(await codeOf(redeem())).toBe("PUSH_REQUIRED");
    await subscribe();
    const { redemption } = await redeem();
    expect(notifications).toEqual(["redemption.confirm"]);
    const confirmed = await guest.guest.confirmRedemption(redemption.id, { token });
    expect(confirmed.redemption.status).toBe("confirmed");
    // A refused request is not reported.
    expect(requests).toEqual(["accrualCreate", "createPushSubscription", "redemptionRequest", "confirmRedemption"]);
  });

  it("keeps the daily limit", async () => {
    const { accrue } = await open();
    await accrue(2);
    expect(await codeOf(accrue(1))).toBe("LIMIT_EXCEEDED");
  });

  it("streams events live and ends them on abort", async () => {
    const { guest, accrue } = await open();
    const abort = new AbortController();
    const seen: string[] = [];
    const states: string[] = [];
    const reading = (async () => {
      for await (const event of guest.guest.events({ signal: abort.signal, onConnection: (s) => states.push(s) })) {
        seen.push(event.type);
        abort.abort();
      }
    })();
    await expect.poll(() => states).toEqual(["open"]);
    await accrue(1);
    await reading;
    expect(seen).toEqual(["accrual.created"]);
  });

  it("keeps the cookies of each visitor apart and forgets a signed-out session", async () => {
    const { staff, guest } = await open();
    expect(await codeOf(guest.auth.session())).toBe("UNAUTHENTICATED");
    expect((await staff.auth.session()).staff.role).toBe("cashier");
    await staff.auth.logout();
    expect(await codeOf(staff.auth.session())).toBe("UNAUTHENTICATED");
  });

  it("rejects an aborted request", async () => {
    await open();
    await expect(mock.createFetch()(`${origin}/api/v1/meta`, { signal: AbortSignal.abort() })).rejects.toThrow(/abort/i);
  });
});
