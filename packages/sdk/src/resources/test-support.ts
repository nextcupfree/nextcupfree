import { type Context, enc } from "./context.ts";
import type { Body, Ok, QueryOf } from "./types.ts";

/**
 * Test-support extension (`/_test/*`). Exists only in test builds of a
 * server; production servers answer 404.
 */
export function testSupport({ t }: Context) {
  return {
    reset: (): Promise<void> => t.request("POST", "/_test/reset"),
    createBusiness: (input: Body<"testCreateBusiness"> = {}): Promise<Ok<"testCreateBusiness">> =>
      t.request("POST", "/_test/businesses", { body: input }),
    createStaffSession: (input: Body<"testCreateStaffSession">): Promise<Ok<"testCreateStaffSession">> =>
      t.request("POST", "/_test/staff-sessions", { body: input }),
    /** Shift the server clock used for limits and windows. */
    setClock: (offsetSeconds: number): Promise<Ok<"testSetClock">> => t.request("POST", "/_test/clock", { body: { offsetSeconds } }),
    /** Notifications the server would have sent. */
    notifications: (query: QueryOf<"testListNotifications"> = {}): Promise<Ok<"testListNotifications">> =>
      t.request("GET", "/_test/notifications", { query }),
    /** Report the payment provider outcome of a Plan payment. */
    settlePlanPayment: (id: string, result: Body<"testSettlePlanPayment">["result"]): Promise<Ok<"testSettlePlanPayment">> =>
      t.request("POST", `/_test/plan-payments/${enc(id)}/settle`, { body: { result } }),
    /** Callback parameters the simulated provider would send for a sign-in state and a provider account. */
    socialAuthorize: (input: Body<"testSocialAuthorize">): Promise<Ok<"testSocialAuthorize">> =>
      t.request("POST", "/_test/social/authorize", { body: input }),
    /** Wallet pass updates the server would have sent (Apple pushes, Google object and class updates). */
    walletUpdates: (query: QueryOf<"testListWalletUpdates"> = {}): Promise<Ok<"testListWalletUpdates">> =>
      t.request("GET", "/_test/wallet-updates", { query }),
    /** Emails the server would have sent. */
    emails: (query: QueryOf<"testListEmails"> = {}): Promise<Ok<"testListEmails">> => t.request("GET", "/_test/emails", { query }),
  };
}
