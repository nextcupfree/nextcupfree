// Applies live guest events (accruals, push-ready, redemptions, prepaid packs) to the cards store.
import { ProtocolError } from "@nextcupfree/sdk";
import { useEffect, useState } from "react";
import { useSdk } from "../app/sdk-context.tsx";
import { useCards, useCardsActions, type CardsAction } from "./cards-store.tsx";
import type { GuestEvent } from "./types.ts";

export function eventActions(event: GuestEvent): CardsAction[] {
  switch (event.type) {
    case "accrual.created": {
      const actions: CardsAction[] = [{ type: "customer", customer: event.data.customer }];
      // Only a Stamp given at the register asks for a review, not welcome Stamps or adjustments.
      const operation = event.data.operation;
      if (operation?.kind === "accrual") actions.push({ type: "accrued", customerId: event.data.customer.id, at: Date.now() });
      if (operation?.kind === "survey") actions.push({ type: "surveyRewarded", customerId: event.data.customer.id, programId: operation.programId });
      return actions;
    }
    case "customer.pushReady":
    case "pack.changed":
      return [{ type: "customer", customer: event.data.customer }];
    case "redemption.requested":
    case "redemption.confirmed":
    case "redemption.expired":
      return [
        { type: "customer", customer: event.data.customer },
        { type: "redemption", redemption: event.data.redemption },
      ];
  }
}

/** Keeps one guest event stream open while the guest has cards and the page is visible. */
export function useGuestEvents(): void {
  const sdk = useSdk();
  const { cards } = useCards();
  const { dispatch } = useCardsActions();
  const hasCards = Object.keys(cards).length > 0;
  const [visible, setVisible] = useState(() => typeof document === "undefined" || document.visibilityState !== "hidden");

  useEffect(() => {
    const update = () => setVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  useEffect(() => {
    if (!hasCards || !visible) return undefined;
    const controller = new AbortController();
    const run = async () => {
      try {
        for await (const event of sdk.guest.events({ signal: controller.signal })) {
          for (const action of eventActions(event)) dispatch(action);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        // Fatal (4xx/501): the SDK already retries network errors; do not loop.
        if (import.meta.env.DEV) console.info("[client] events stopped", error instanceof ProtocolError ? error.code : "UNKNOWN");
      }
    };
    void run();
    return () => controller.abort();
  }, [sdk, hasCards, visible, dispatch]);
}

/** Mount point for `useGuestEvents` inside the providers. */
export function GuestEvents(): null {
  useGuestEvents();
  return null;
}
