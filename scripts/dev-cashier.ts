// Dev cashier for manual end-to-end checks of the guest app against the mock server.
// Usage: `pnpm dev:cashier [-- --mock http://127.0.0.1:4010] [--app http://localhost:5173] [--no-auto]`.
// Seeds a business, prints the register link for the guest app and, unless --no-auto,
// accrues one Stamp per Scan and requests a Redemption once the balance reaches the Reward cost.
import { parseArgs } from "node:util";
import { createClient, ProtocolError, type ProgramConfig, type RegisterEvent } from "../packages/sdk/src/index.ts";

const { values: args } = parseArgs({
  options: {
    mock: { type: "string", default: process.env["MOCK_URL"] ?? "http://127.0.0.1:4010" },
    app: { type: "string", default: process.env["APP_URL"] ?? "http://localhost:5173" },
    "no-auto": { type: "boolean", default: false },
  },
});
const mockUrl = new URL(args.mock).origin;
const appUrl = new URL(args.app).origin;
const auto = !args["no-auto"];

const reward = { id: "free-coffee", counter: "stamps", cost: 6, attrs: { public: { title: "Бесплатный кофе" } } };
const program: ProgramConfig = {
  mechanic: "stamps",
  assetPack: "coffee-classic",
  // A generous daily limit: repeated manual runs must not hit maxPerDay.
  counters: { stamps: { maxPerOperation: 3, maxPerDay: 50, cooldownMinutes: 0, welcome: 1, carryOver: false } },
  rewards: [reward],
};

function log(message: string): void {
  console.log(`[dev:cashier] ${new Date().toISOString().slice(11, 19)} ${message}`);
}

/** Browser-like fetch: one cookie jar, Origin of the mock (allowed for staff requests). */
function cookieFetch(): typeof fetch {
  const jar = new Map<string, string>();
  return async (input, init = {}) => {
    const headers = new Headers(init.headers);
    if (jar.size > 0) headers.set("Cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "));
    headers.set("Origin", mockUrl);
    const res = await fetch(input, { ...init, headers });
    for (const cookie of res.headers.getSetCookie()) {
      const [pair = ""] = cookie.split(";");
      const eq = pair.indexOf("=");
      if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
    return res;
  };
}

function describe(error: unknown): string {
  return error instanceof ProtocolError ? `${error.code} (${error.status})` : String(error);
}

async function main(): Promise<void> {
  const sdk = createClient({ baseUrl: `${mockUrl}/api/v1`, fetch: cookieFetch(), reconnectDelayMs: 500 });
  const business = await sdk.testSupport.createBusiness({ name: "Кофейня (dev)", locations: 1, program });
  const register = business.locations[0];
  if (!register) throw new Error("the mock returned a business without locations");
  await sdk.testSupport.createStaffSession({ businessId: business.businessId, role: "owner" });

  log(`business ${business.businessId}, program ${business.programId}, register ${register.registerId}`);
  log(`guest link:    ${appUrl}/q/${register.registerCode}`);
  log(`notifications: ${mockUrl}/_dev/push`);
  log(auto ? `auto: +1 stamp per scan, redemption at ${reward.cost}` : "auto off: printing events only");

  const pending = new Set<string>();
  const ac = new AbortController();
  process.once("SIGINT", () => ac.abort());

  const balanceOf = (customer: { balances?: Record<string, Record<string, number>> }): number =>
    customer.balances?.[business.programId]?.[reward.counter] ?? 0;

  const requestRedemption = async (customerId: string, marker: string): Promise<void> => {
    if (pending.has(customerId)) return;
    pending.add(customerId);
    try {
      await sdk.commands.redemptionRequest({ customerId, programId: business.programId, rewardId: reward.id, registerId: register.registerId });
    } catch (error) {
      pending.delete(customerId);
      log(`${marker} redemption request failed: ${describe(error)}`);
    }
  };

  const handle = async (event: RegisterEvent): Promise<void> => {
    switch (event.type) {
      case "scan.created": {
        const { customer } = event.data;
        log(`scan        ${customer.marker} balance ${balanceOf(customer)}`);
        if (!auto) return;
        try {
          const result = await sdk.commands.accrualCreate({
            customerId: customer.id,
            programId: business.programId,
            counter: reward.counter,
            amount: 1,
            registerId: register.registerId,
          });
          if (result.balance >= reward.cost) {
            if (customer.pushReady) await requestRedemption(customer.id, customer.marker);
            else log(`${customer.marker} has ${result.balance}: turn on notifications on the card, then scan again`);
          }
        } catch (error) {
          log(`${customer.marker} accrual failed: ${describe(error)}`);
        }
        return;
      }
      case "accrual.created":
        log(`accrual     ${event.data.customer.marker} balance ${event.data.balance}`);
        return;
      case "customer.pushReady":
        log(`push-ready  ${event.data.customer.marker}`);
        if (auto && balanceOf(event.data.customer) >= reward.cost) await requestRedemption(event.data.customer.id, event.data.customer.marker);
        return;
      case "redemption.requested":
        log(`redemption  ${event.data.customer.marker} requested: tap the notification on ${mockUrl}/_dev/push`);
        return;
      case "redemption.confirmed":
      case "redemption.expired":
        pending.delete(event.data.customer.id);
        log(`redemption  ${event.data.customer.marker} ${event.type.split(".")[1]} balance ${balanceOf(event.data.customer)}`);
        return;
    }
  };

  try {
    for await (const event of sdk.registers.events(register.registerId, { signal: ac.signal })) await handle(event);
  } catch (error) {
    if (!ac.signal.aborted) throw error;
  }
  log("stopped");
}

main().catch((error: unknown) => {
  console.error(`[dev:cashier] ${describe(error)}`);
  if (error instanceof TypeError) console.error(`[dev:cashier] is the mock server running at ${mockUrl}? (pnpm --filter @nextcupfree/mock-server start)`);
  process.exit(1);
});
