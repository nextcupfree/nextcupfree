// `/claim?token=…`: takes a Card import by its Claim link once (StrictMode mounts twice; the request is shared).
import { ProtocolError } from "@nextcupfree/sdk";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useCardsActions } from "../../shared/cards-store.tsx";
import { errorCode } from "../../shared/errors.ts";
import type { GuestCard } from "../../shared/types.ts";

export type ClaimFailure = "invalid" | "expired" | "program" | "error";
export type ClaimState = { status: "working" } | { status: "failed"; reason: ClaimFailure; error?: unknown };

const claims = new Map<string, Promise<{ businessId: string; cards: GuestCard[] }>>();

function failureOf(error: unknown): ClaimFailure {
  if (!(error instanceof ProtocolError) || error.code !== "VALIDATION_FAILED") return "error";
  const reason = error.details["reason"];
  if (reason === "expired") return "expired";
  if (reason === "program") return "program";
  return "invalid";
}

/** Reads the token once, removes it from the URL, claims and opens the card of the business. */
export function useClaimCardImport(): ClaimState {
  const sdk = useSdk();
  const navigate = useNavigate();
  const location = useLocation();
  const { dispatch } = useCardsActions();
  const token = useRef(new URLSearchParams(location.search).get("token"));
  const [state, setState] = useState<ClaimState>(token.current ? { status: "working" } : { status: "failed", reason: "invalid" });

  useEffect(() => {
    const value = token.current;
    if (!value) return undefined;
    let active = true;
    // The token must not stay in the address bar or the history.
    if (new URLSearchParams(location.search).has("token")) void navigate(location.pathname, { replace: true });
    let request = claims.get(value);
    if (!request) {
      request = sdk.guest.claimCardImport({ token: value });
      claims.set(value, request);
    }
    request.then(
      ({ businessId, cards }) => {
        if (!active) return;
        dispatch({ type: "loaded", cards });
        void navigate(`/cards/${encodeURIComponent(businessId)}`, { replace: true });
      },
      (error: unknown) => {
        if (!active) return;
        if (import.meta.env.DEV) console.warn("[client/claim] claim failed", errorCode(error));
        setState({ status: "failed", reason: failureOf(error), error });
      },
    );
    return () => {
      active = false;
    };
    // The token is read once on mount.
  }, [sdk, dispatch, navigate]);

  return state;
}
