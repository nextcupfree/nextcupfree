import { readCallbackParams, Spinner, Stack, Notice, useLocale, useT, type SocialCallback } from "@nextcupfree/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useCardsActions } from "../../shared/cards-store.tsx";
import { errorCode } from "../../shared/errors.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import type { GuestCard } from "../../shared/types.ts";
import { socialMessages } from "./messages.ts";
import { appPath, providerName, refusalOf, type Refusal, type SocialReturn } from "./social.ts";

type Result = { outcome: "linked" | "joined"; returnTo?: string; cards: GuestCard[] };

// One request per state across StrictMode remounts; a retry reuses the key.
const completions = new Map<string, Promise<Result>>();
const keys = new Map<string, string>();

function complete(run: (key: string) => Promise<Result>, state: string): Promise<Result> {
  let request = completions.get(state);
  if (!request) {
    let key = keys.get(state);
    if (!key) {
      key = crypto.randomUUID();
      keys.set(state, key);
    }
    request = run(key);
    completions.set(state, request);
  }
  return request;
}

type View = { state: "working" } | { state: "refused"; refusal: Refusal } | { state: "error"; error: unknown };

/** `/social/:provider` — the provider sends the browser back here; the server decides the outcome. */
export function SocialCallbackPage() {
  const t = useT(socialMessages);
  const { locale } = useLocale();
  const sdk = useSdk();
  const navigate = useNavigate();
  const location = useLocation();
  const { provider = "" } = useParams();
  const { dispatch } = useCardsActions();
  const callback = useRef<SocialCallback | null>(readCallbackParams(location.search));
  const [view, setView] = useState<View>(callback.current ? { state: "working" } : { state: "refused", refusal: "failed" });
  const [attempt, setAttempt] = useState(0);

  // The code is single-use: keep it out of the address bar and history.
  useEffect(() => {
    if (location.search !== "") void navigate(location.pathname, { replace: true });
  }, [location.search, location.pathname, navigate]);

  useEffect(() => {
    const input = callback.current;
    if (!input) return undefined;
    let active = true;
    complete((key) => sdk.guest.recovery.social.complete(input, { idempotencyKey: key }), input.state).then(
      (result) => {
        if (!active) return;
        dispatch({ type: "loaded", cards: result.cards });
        const back: SocialReturn = { social: { outcome: result.outcome, provider } };
        void navigate(appPath(result.returnTo), { replace: true, state: back });
      },
      (cause: unknown) => {
        if (!active) return;
        completions.delete(input.state);
        if (import.meta.env.DEV) console.warn("[social] complete failed", errorCode(cause));
        const refusal = refusalOf(cause);
        setView(refusal ? { state: "refused", refusal } : { state: "error", error: cause });
      },
    );
    return () => {
      active = false;
    };
  }, [sdk, dispatch, navigate, provider, attempt]);

  const retry = useCallback(() => {
    setView({ state: "working" });
    setAttempt((n) => n + 1);
  }, []);

  return (
    <Stack gap={3}>
      <h1>{t("social.title")}</h1>
      {view.state === "working" ? <Spinner label={t("social.working")} /> : null}
      {view.state === "refused" ? (
        <Notice tone="warning">
          {view.refusal === "alreadyLinked" ? t("social.alreadyLinked", { provider: providerName(provider, locale) }) : t(`social.${view.refusal}`)}
        </Notice>
      ) : null}
      {view.state === "error" ? <ErrorNotice error={view.error} onRetry={retry} /> : null}
      {view.state === "working" ? null : <Link to="/">{t("social.home")}</Link>}
    </Stack>
  );
}
