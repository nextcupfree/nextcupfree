// One run of the demo: a coffee shop in the in-browser mock, a guest's phone and a Cashier's session.
// Loaded only when the visitor starts the demo.
import { createBrowserMock, type NotificationPayload } from "@nextcupfree/mock-server/browser";
import { createClient, type ProgramConfig } from "@nextcupfree/sdk";
import { translate, type Locale } from "@nextcupfree/ui";
import { demoMessages } from "./messages.ts";
import type { StepId } from "./steps.ts";

export const rewardCost = 6;

export type DemoSession = {
  phoneFetch: typeof fetch;
  registerFetch: typeof fetch;
  /** The guest app's path behind the Register code. */
  scanPath: string;
  /** The admin app's path of the Register page. */
  registerPath: string;
  close: () => void;
};

export type DemoListeners = {
  onStep: (step: StepId) => void;
  /** A step to do again: the Redemption ended without the guest's confirmation. */
  onStepUndone: (step: StepId) => void;
  /** The notification on the phone; `null` when it no longer applies. */
  onNotification: (payload: NotificationPayload | null) => void;
};

function program(rewardTitle: string): ProgramConfig {
  return {
    mechanic: "stamps",
    assetPack: "coffee-classic",
    // Extra Stamps carry over and the daily limit is out of the way, so the visitor never hits a dead end.
    counters: { stamps: { maxPerOperation: 3, maxPerDay: 1000, cooldownMinutes: 0, welcome: 1, carryOver: true } },
    rewards: [{ id: "reward-1", counter: "stamps", cost: rewardCost, attrs: { public: { title: rewardTitle } } }],
  };
}

export async function startSession(locale: Locale, { onStep, onStepUndone, onNotification }: DemoListeners, origin = window.location.origin): Promise<DemoSession> {
  const t = (key: keyof typeof demoMessages.ru) => translate(demoMessages, locale, key);
  const mock = createBrowserMock({ origin });
  const connect = (fetch: typeof globalThis.fetch) => createClient({ baseUrl: `${origin}/api/v1`, fetch, locale });

  // The Owner sets the shop up; the texts of notifications follow the Owner's language.
  const owner = connect(mock.createFetch());
  const { businessId, programId, locations } = await owner.testSupport.createBusiness({ name: t("shop.name"), locations: 1, program: program(t("shop.reward")) });
  const place = locations[0];
  if (!place) throw new Error("the mock returned a business without locations");
  const { staffId: ownerId } = await owner.testSupport.createStaffSession({ businessId, role: "owner" });
  const registerFetch = mock.createFetch();
  const cashier = connect(registerFetch);
  const { staffId: cashierId } = await cashier.testSupport.createStaffSession({ businessId, role: "cashier" });
  await Promise.all([
    owner.entities.update("staff", ownerId, { locale }),
    owner.entities.update("staff", cashierId, { displayName: t("shop.cashier") }),
    owner.entities.update("location", place.locationId, { name: t("shop.location") }),
    owner.entities.update("register", place.registerId, { name: t("shop.register") }),
    cashier.entities.update("staff", cashierId, { locale }),
  ]);

  const phoneFetch = mock.createFetch();
  const guest = connect(phoneFetch);
  const cardIsFull = async () => {
    const { cards } = await guest.guest.cards();
    return cards.some((card) => (card.customer.balances[programId]?.["stamps"] ?? 0) >= rewardCost);
  };
  // The Redemption that waits for the guest; a new request replaces the earlier one.
  let pending: string | undefined;
  let finished = false;
  mock.onNotification((payload) => {
    pending = payload.redemptionId;
    onNotification(payload);
  });
  mock.onRequest((operationId) => {
    if (operationId === "guestScan") onStep("scan");
    if (operationId === "createPushSubscription") onStep("push");
    if (operationId === "redemptionRequest") onStep("redeem");
    if (operationId === "accrualCreate") void cardIsFull().then((full) => full && onStep("stamps"));
    if (operationId === "confirmRedemption") {
      finished = true;
      onStep("confirm");
      onNotification(null);
    }
  });
  const closing = new AbortController();
  const watchRedemptions = async () => {
    for await (const event of cashier.registers.events(place.registerId, { signal: closing.signal })) {
      // Also sent for a cancelled one.
      if (event.type !== "redemption.expired" || event.data.redemption.id !== pending) continue;
      pending = undefined;
      onNotification(null);
      if (!finished) onStepUndone("redeem");
    }
  };
  watchRedemptions().catch((error: unknown) => {
    if (import.meta.env.DEV && !closing.signal.aborted) console.warn("[demo] register events stopped", error);
  });
  return {
    phoneFetch,
    registerFetch,
    scanPath: `/q/${place.registerCode}`,
    registerPath: `/registers/${place.registerId}`,
    close: () => {
      closing.abort();
      mock.close();
    },
  };
}
