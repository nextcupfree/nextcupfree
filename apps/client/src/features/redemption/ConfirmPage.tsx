import { ProtocolError } from "@nextcupfree/sdk";
import { Notice, Spinner, Stack, useT } from "@nextcupfree/ui";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useCards, useCardsActions } from "../../shared/cards-store.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import type { Redemption } from "../../shared/types.ts";
import { redemptionMessages } from "./messages.ts";
import { cardOfCustomer, rewardTitle } from "./reward.ts";

type Result = { redemption: Redemption };

/** One confirm request per redemption and token, across StrictMode remounts. */
const inFlight = new Map<string, Promise<Result>>();

/** Errors that mean "this link can no longer confirm"; VALIDATION_FAILED: the Redemption expired or was cancelled (protocol). */
const expiredCodes = new Set(["UNAUTHENTICATED", "FORBIDDEN", "NOT_FOUND", "VALIDATION_FAILED"]);

/**
 * `/redemptions/:redemptionId?confirmToken=…` — opened by tapping the notification.
 * Confirms automatically; without a token it never offers a confirm button (ADR-0002).
 */
export function ConfirmPage() {
  const t = useT(redemptionMessages);
  const sdk = useSdk();
  const navigate = useNavigate();
  const location = useLocation();
  const { redemptionId = "" } = useParams();
  const { cards, status } = useCards();
  const { dispatch, refresh } = useCardsActions();
  // The token is read once, then removed from the address bar and history.
  const token = useRef<string | null>(new URLSearchParams(location.search).get("confirmToken"));
  const [result, setResult] = useState<Redemption | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (new URLSearchParams(location.search).has("confirmToken")) void navigate(location.pathname, { replace: true });
  }, [location.search, location.pathname, navigate]);

  useEffect(() => {
    if (status === "idle") void refresh();
  }, [status, refresh]);

  useEffect(() => {
    const confirmToken = token.current;
    if (!confirmToken) return undefined;
    let active = true;
    const key = `${redemptionId}:${confirmToken}:${attempt}`;
    let request = inFlight.get(key);
    if (!request) {
      request = sdk.guest.confirmRedemption(redemptionId, { token: confirmToken });
      inFlight.set(key, request);
    }
    request.then(
      ({ redemption }) => {
        if (!active) return;
        setResult(redemption);
        dispatch({ type: "redemption", redemption });
        void refresh();
      },
      (cause: unknown) => {
        if (active) setError(cause);
      },
    );
    return () => {
      active = false;
    };
  }, [sdk, redemptionId, attempt, dispatch, refresh]);

  const list = Object.values(cards);
  const card = result ? cardOfCustomer(list, result.customerId) : undefined;
  const back = card ? (
    <Link to={`/cards/${encodeURIComponent(card.business.id)}`}>{t("redemption.toCard")}</Link>
  ) : (
    <Link to="/">{t("redemption.toCards")}</Link>
  );

  if (!token.current) {
    return (
      <Stack gap={3}>
        <Notice>{t("redemption.noToken")}</Notice>
        {back}
      </Stack>
    );
  }
  if (result) {
    const reward = rewardTitle(list, result) ?? t("redemption.rewardFallback");
    return (
      <Stack gap={3}>
        <Notice tone="success">{t("redemption.confirmed", { reward })}</Notice>
        {back}
      </Stack>
    );
  }
  if (error) {
    const expired = error instanceof ProtocolError && expiredCodes.has(error.code);
    return (
      <Stack gap={3}>
        {expired ? <Notice tone="warning">{t("redemption.expiredLink")}</Notice> : <ErrorNotice error={error} onRetry={() => {
          setError(null);
          setAttempt((n) => n + 1);
        }} />}
        {back}
      </Stack>
    );
  }
  return (
    <Stack gap={3} align="center">
      <Spinner label={t("redemption.confirming")} />
      <p>{t("redemption.confirming")}</p>
    </Stack>
  );
}
