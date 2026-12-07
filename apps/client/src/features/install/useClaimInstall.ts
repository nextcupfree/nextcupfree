// First launch of the installed iOS app: `/?install=<token>` joins this Device to the guest (ADR-0008).
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useCardsActions } from "../../shared/cards-store.tsx";
import { errorCode } from "../../shared/errors.ts";
import type { GuestCard } from "../../shared/types.ts";

export type ClaimState = "none" | "claiming" | "claimed" | "failed";

const claims = new Map<string, Promise<{ cards: GuestCard[] }>>();

export function useClaimInstall(): ClaimState {
  const sdk = useSdk();
  const navigate = useNavigate();
  const location = useLocation();
  const { dispatch } = useCardsActions();
  const token = useRef(new URLSearchParams(location.search).get("install"));
  const [state, setState] = useState<ClaimState>(token.current ? "claiming" : "none");

  useEffect(() => {
    const install = token.current;
    if (!install) return undefined;
    let active = true;
    let request = claims.get(install);
    if (!request) {
      request = sdk.guest.claimInstall({ token: install });
      claims.set(install, request);
    }
    if (new URLSearchParams(location.search).has("install")) void navigate("/", { replace: true });
    request.then(
      ({ cards }) => {
        if (!active) return;
        dispatch({ type: "loaded", cards });
        setState("claimed");
      },
      (error: unknown) => {
        if (!active) return;
        if (import.meta.env.DEV) console.warn("[client/install] claim failed", errorCode(error));
        setState("failed");
      },
    );
    return () => {
      active = false;
    };
    // The token is read once on mount; later location changes are irrelevant.
  }, [sdk, dispatch, navigate]);

  return state;
}
