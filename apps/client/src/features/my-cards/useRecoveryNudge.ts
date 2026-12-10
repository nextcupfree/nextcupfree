// Whether to suggest saving the cards: the guest has a balance and no recovery method (passkey, email or linked account).
import { useEffect, useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import type { GuestCard } from "../../shared/types.ts";

function hasStamps(cards: readonly GuestCard[]): boolean {
  return cards.some((card) => Object.values(card.customer.balances).some((counters) => Object.values(counters).some((value) => value > 0)));
}

export function useRecoveryNudge(cards: readonly GuestCard[]): boolean {
  const sdk = useSdk();
  const [nudge, setNudge] = useState(false);
  const eligible = hasStamps(cards);

  useEffect(() => {
    if (!eligible) {
      setNudge(false);
      return undefined;
    }
    let active = true;
    sdk.guest.recovery.get().then(
      (recovery) => {
        if (active) setNudge(recovery.email === undefined && recovery.passkeys.length === 0 && recovery.social.length === 0);
      },
      // NOT_IMPLEMENTED or offline: no nudge rather than an error.
      () => {
        if (active) setNudge(false);
      },
    );
    return () => {
      active = false;
    };
  }, [sdk, eligible]);

  return nudge;
}
