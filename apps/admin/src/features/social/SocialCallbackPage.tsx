import type { Schemas } from "@nextcupfree/sdk";
import { Notice, readCallbackParams, Spinner, Stack, useLocale, useT, type SocialCallback } from "@nextcupfree/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSession } from "../../app/session.tsx";
import { errorCode } from "../../shared/errors.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { socialMessages } from "./messages.ts";
import { providerName, refusalOf, type Refusal } from "./social.ts";

type Result = Schemas["SocialStaffResult"];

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

type View = { state: "working" } | { state: "checkEmail" } | { state: "refused"; refusal: Refusal } | { state: "error"; error: unknown };

/** `/social/:provider` — the provider sends the browser back here; the server decides the outcome. */
export function SocialCallbackPage() {
  const t = useT(socialMessages);
  const { locale } = useLocale();
  const sdk = useSdk();
  const navigate = useNavigate();
  const location = useLocation();
  const { provider = "" } = useParams();
  const { state: session, signedIn } = useSession();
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
    complete((key) => sdk.auth.social.complete(input, { idempotencyKey: key }), input.state).then(
      (result) => {
        if (!active) return;
        if (result.outcome === "signedIn" && result.session) {
          signedIn(result.session);
          void navigate("/", { replace: true });
        } else if (result.outcome === "linked") {
          void navigate("/account", { replace: true, state: { socialLinked: provider } });
        } else {
          setView({ state: "checkEmail" });
        }
      },
      (cause: unknown) => {
        if (!active) return;
        completions.delete(input.state);
        if (import.meta.env.DEV) console.warn("[admin] social complete failed", errorCode(cause));
        const refusal = refusalOf(cause);
        setView(refusal ? { state: "refused", refusal } : { state: "error", error: cause });
      },
    );
    return () => {
      active = false;
    };
  }, [sdk, signedIn, navigate, provider, attempt]);

  const retry = useCallback(() => {
    setView({ state: "working" });
    setAttempt((n) => n + 1);
  }, []);

  const name = providerName(provider, locale);
  const message = (refusal: Refusal) =>
    refusal === "alreadyLinked" || refusal === "emailRequired" ? t(`social.${refusal}`, { provider: name }) : t(`social.${refusal}`);
  const back = session.status === "signed-in" ? <Link to="/account">{t("social.toAccount")}</Link> : <Link to="/sign-in">{t("social.toSignIn")}</Link>;

  return (
    <Stack gap={4} className="ncf-auth">
      <h1>{name}</h1>
      {view.state === "working" ? <Spinner label={t("social.working")} /> : null}
      {view.state === "checkEmail" ? <Notice tone="success">{t("social.checkEmail")}</Notice> : null}
      {view.state === "refused" ? <Notice tone="warning">{message(view.refusal)}</Notice> : null}
      {view.state === "error" ? <ErrorNotice error={view.error} onRetry={retry} /> : null}
      {view.state === "working" ? null : back}
    </Stack>
  );
}
