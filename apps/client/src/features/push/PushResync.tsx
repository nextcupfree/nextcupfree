import { useEffect, useRef } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { useCards } from "../../shared/cards-store.tsx";
import { errorCode } from "../../shared/errors.ts";
import { resyncPushSubscription } from "./subscribe.ts";

/** Once per app start: re-sends this Device's push subscription when the guest has cards. */
export function PushResync(): null {
  const sdk = useSdk();
  const hasCards = Object.keys(useCards().cards).length > 0;
  const done = useRef(false);

  useEffect(() => {
    if (!hasCards || done.current) return;
    done.current = true;
    resyncPushSubscription(sdk).catch((error: unknown) => {
      if (import.meta.env.DEV) console.warn("[client/push] resync failed", errorCode(error));
    });
  }, [sdk, hasCards]);

  return null;
}
