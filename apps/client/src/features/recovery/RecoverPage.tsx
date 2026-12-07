import { Notice, Spinner, Stack, useT } from "@nextcupfree/ui";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useCardsActions } from "../../shared/cards-store.tsx";
import { isNoGuest } from "../../shared/errors.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import type { GuestCard } from "../../shared/types.ts";
import { recoveryMessages } from "./messages.ts";

const verifications = new Map<string, Promise<{ cards: GuestCard[] }>>();

/** `/recover?token=…` — the recovery email link: links the email or restores the guest on this device. */
export function RecoverPage() {
  const t = useT(recoveryMessages);
  const sdk = useSdk();
  const navigate = useNavigate();
  const location = useLocation();
  const { dispatch } = useCardsActions();
  const token = useRef(new URLSearchParams(location.search).get("token"));
  const [state, setState] = useState<"working" | "done" | "failed">(token.current ? "working" : "failed");
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const value = token.current;
    if (!value) return undefined;
    let active = true;
    if (new URLSearchParams(location.search).has("token")) void navigate(location.pathname, { replace: true });
    let request = verifications.get(value);
    if (!request) {
      request = sdk.guest.recovery.verifyEmail({ token: value });
      verifications.set(value, request);
    }
    request.then(
      ({ cards }) => {
        if (!active) return;
        dispatch({ type: "loaded", cards });
        setState("done");
      },
      (cause: unknown) => {
        if (!active) return;
        setError(cause);
        setState("failed");
      },
    );
    return () => {
      active = false;
    };
    // The token is read once on mount.
  }, [sdk, dispatch, navigate]);

  return (
    <Stack gap={3}>
      <h1>{t("recovery.restoreTitle")}</h1>
      {state === "working" ? <Spinner label={t("recovery.recovering")} /> : null}
      {state === "done" ? <Notice tone="success">{t("recovery.restored")}</Notice> : null}
      {state === "failed" && !token.current ? <Notice tone="warning">{t("recovery.missingToken")}</Notice> : null}
      {state === "failed" && error ? isNoGuest(error) ? <Notice tone="warning">{t("recovery.linkExpired")}</Notice> : <ErrorNotice error={error} /> : null}
      <Link to="/">{t("recovery.home")}</Link>
    </Stack>
  );
}
