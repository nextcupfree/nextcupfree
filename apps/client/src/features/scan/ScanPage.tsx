import { Spinner, Stack, useT } from "@nextcupfree/ui";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useCards, useCardsActions } from "../../shared/cards-store.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import type { GuestScanResult } from "../../shared/types.ts";
import { scanMessages } from "./messages.ts";

/** State passed to the card page right after a Scan. */
export type ScannedState = { justScanned: true };

/**
 * `/q/:registerCode` — registers the Scan, then replaces itself with the card
 * so a reload does not scan again.
 */
export function ScanPage() {
  const t = useT(scanMessages);
  const sdk = useSdk();
  const navigate = useNavigate();
  const { dispatch, refresh } = useCardsActions();
  // On a fresh start the scan result is all the store has: the card fields it lacks (consent, the
  // birthday, a pending referral) come with the full cards, loaded once after the scan.
  const { status, stale } = useCards();
  const cardsLoaded = useRef(false);
  cardsLoaded.current = !stale && (status === "ready" || status === "loading");
  const { registerCode = "" } = useParams();
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  // One request per register code and attempt, also under StrictMode's double effects.
  const request = useRef<{ key: string; promise: Promise<GuestScanResult> } | null>(null);

  useEffect(() => {
    let active = true;
    const key = `${registerCode}#${attempt}`;
    if (request.current?.key !== key) request.current = { key, promise: sdk.guest.scan({ registerCode }) };
    request.current.promise.then(
      (result) => {
        if (!active) return;
        dispatch({ type: "scanned", result });
        if (!cardsLoaded.current) void refresh();
        const state: ScannedState = { justScanned: true };
        void navigate(`/cards/${encodeURIComponent(result.business.id)}`, { replace: true, state });
      },
      (cause: unknown) => {
        if (active) setError(cause);
      },
    );
    return () => {
      active = false;
    };
  }, [sdk, registerCode, attempt, dispatch, refresh, navigate]);

  if (error) {
    return (
      <Stack gap={3}>
        <ErrorNotice
          error={error}
          messages={{ NOT_FOUND: t("scan.notFound"), RATE_LIMITED: t("scan.rateLimited") }}
          onRetry={() => {
            setError(null);
            setAttempt((n) => n + 1);
          }}
        />
        <Link to="/">{t("scan.home")}</Link>
      </Stack>
    );
  }
  return (
    <Stack gap={3} align="center">
      <Spinner label={t("scan.loading")} />
      <p>{t("scan.loading")}</p>
    </Stack>
  );
}
