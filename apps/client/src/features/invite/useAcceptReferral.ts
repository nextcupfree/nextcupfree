// `/invite?code=…`: accepts a Referral link once (StrictMode mounts twice; the request is shared).
import { ProtocolError } from "@nextcupfree/sdk";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useCardsActions } from "../../shared/cards-store.tsx";
import { errorCode } from "../../shared/errors.ts";
import type { GuestCard } from "../../shared/types.ts";

export type InviteFailure = "unknown" | "program" | "own" | "customer" | "error";
export type InviteState = { status: "working" } | { status: "failed"; reason: InviteFailure; error?: unknown };

const accepts = new Map<string, Promise<{ businessId: string; cards: GuestCard[] }>>();
const reasons: readonly string[] = ["unknown", "program", "own", "customer"];

function failureOf(error: unknown): InviteFailure {
  if (!(error instanceof ProtocolError) || error.code !== "VALIDATION_FAILED") return "error";
  const reason = error.details["reason"];
  return typeof reason === "string" && reasons.includes(reason) ? (reason as InviteFailure) : "unknown";
}

/** Reads the code once, removes it from the URL, accepts and opens the new card of the business. */
export function useAcceptReferral(): InviteState {
  const sdk = useSdk();
  const navigate = useNavigate();
  const location = useLocation();
  const { dispatch } = useCardsActions();
  const code = useRef(new URLSearchParams(location.search).get("code"));
  const [state, setState] = useState<InviteState>(code.current ? { status: "working" } : { status: "failed", reason: "unknown" });

  useEffect(() => {
    const value = code.current;
    if (!value) return undefined;
    let active = true;
    // The code is personal to the friend who shared it: keep it out of the address bar and the history.
    if (new URLSearchParams(location.search).has("code")) void navigate(location.pathname, { replace: true });
    let request = accepts.get(value);
    if (!request) {
      request = sdk.guest.acceptReferral({ code: value });
      accepts.set(value, request);
    }
    request.then(
      ({ businessId, cards }) => {
        if (!active) return;
        dispatch({ type: "loaded", cards });
        void navigate(`/cards/${encodeURIComponent(businessId)}`, { replace: true });
      },
      (error: unknown) => {
        if (!active) return;
        if (import.meta.env.DEV) console.warn("[client/invite] accept failed", errorCode(error));
        setState({ status: "failed", reason: failureOf(error), error });
      },
    );
    return () => {
      active = false;
    };
    // The code is read once on mount.
  }, [sdk, dispatch, navigate]);

  return state;
}
