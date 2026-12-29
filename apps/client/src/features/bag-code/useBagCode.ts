// `/bag?code=…`: uses a Bag code once (StrictMode mounts twice; the request is shared).
import { ProtocolError } from "@nextcupfree/sdk";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useCardsActions } from "../../shared/cards-store.tsx";
import { errorCode } from "../../shared/errors.ts";
import type { GuestCard } from "../../shared/types.ts";

export type BagCodeFailure = "unknown" | "used" | "cancelled" | "expired" | "program" | "full" | "daily" | "error";
export type BagCodeState = { status: "working" } | { status: "failed"; reason: BagCodeFailure; error?: unknown };

const refusals: ReadonlySet<unknown> = new Set(["used", "cancelled", "expired", "program"]);
const uses = new Map<string, Promise<{ businessId: string; cards: GuestCard[] }>>();

export function failureOf(error: unknown): BagCodeFailure {
  if (!(error instanceof ProtocolError)) return "error";
  if (error.code === "LIMIT_EXCEEDED") return error.details["limit"] === "carryOver" ? "full" : "daily";
  if (error.code !== "VALIDATION_FAILED") return "error";
  const reason = error.details["reason"];
  return refusals.has(reason) ? (reason as BagCodeFailure) : "unknown";
}

/** Reads the code once, removes it from the URL, uses it and opens the card of the business. `retry` sends it again. */
export function useBagCode(): { state: BagCodeState; retry: () => void } {
  const sdk = useSdk();
  const navigate = useNavigate();
  const location = useLocation();
  const { dispatch } = useCardsActions();
  const code = useRef(new URLSearchParams(location.search).get("code"));
  // One key for every try: if only the answer was lost, a retry gets it again, even without a device cookie.
  const key = useRef(crypto.randomUUID());
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<BagCodeState>(code.current ? { status: "working" } : { status: "failed", reason: "unknown" });

  useEffect(() => {
    const value = code.current;
    if (!value) return undefined;
    let active = true;
    // The code must not stay in the address bar or the history.
    if (new URLSearchParams(location.search).has("code")) void navigate(location.pathname, { replace: true });
    let request = uses.get(value);
    if (!request) {
      request = sdk.guest.useBagCode({ code: value }, { idempotencyKey: key.current });
      uses.set(value, request);
      // Shared only while it runs: a refused code may work later, and a repeated scan needs the current cards.
      const forget = () => uses.delete(value);
      request.then(forget, forget);
    }
    request.then(
      ({ businessId, cards }) => {
        if (!active) return;
        dispatch({ type: "loaded", cards });
        void navigate(`/cards/${encodeURIComponent(businessId)}`, { replace: true });
      },
      (error: unknown) => {
        if (!active) return;
        if (import.meta.env.DEV) console.warn("[client/bag-code] use failed", errorCode(error));
        setState({ status: "failed", reason: failureOf(error), error });
      },
    );
    return () => {
      active = false;
    };
    // The code is read once on mount; `attempt` sends it again.
  }, [sdk, dispatch, navigate, attempt]);

  const retry = useCallback(() => {
    setState({ status: "working" });
    setAttempt((n) => n + 1);
  }, []);
  return { state, retry };
}
