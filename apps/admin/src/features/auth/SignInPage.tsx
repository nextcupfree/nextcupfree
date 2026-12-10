import { Notice, Spinner, Stack, useT } from "@nextcupfree/ui";
import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSession } from "../../app/session.tsx";
import { protocolCode } from "../../shared/error-details.ts";
import { errorCode } from "../../shared/errors.ts";
import type { Session } from "../../shared/types.ts";
import { AuthError } from "./AuthError.tsx";
import { EmailLinkForm } from "./EmailLinkForm.tsx";
import { authMessages } from "./messages.ts";
import { PasskeySignIn } from "./PasskeySignIn.tsx";
import { SocialSignIn } from "../social/index.ts";

/** One verify request per token, across StrictMode remounts (a link works only once). */
const inFlight = new Map<string, Promise<Session>>();

const expiredCodes = new Set(["UNAUTHENTICATED", "VALIDATION_FAILED", "NOT_FOUND"]);

/**
 * `/sign-in` — email link, passkey or a social provider. `/sign-in?token=…` is the link from the email
 * (sign-in, Business sign-up, invite): verified once, then removed from the address bar.
 */
export function SignInPage() {
  const t = useT(authMessages);
  const sdk = useSdk();
  const navigate = useNavigate();
  const location = useLocation();
  const { state, signedIn } = useSession();
  // The token is read once, then removed from the address bar and history.
  const token = useRef<string | null>(new URLSearchParams(location.search).get("token"));
  const [verifying, setVerifying] = useState(token.current !== null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (new URLSearchParams(location.search).has("token")) void navigate(location.pathname, { replace: true });
  }, [location.search, location.pathname, navigate]);

  useEffect(() => {
    const value = token.current;
    if (!value) return undefined;
    let active = true;
    let request = inFlight.get(value);
    if (!request) {
      request = sdk.auth.verifyEmailLink({ token: value });
      inFlight.set(value, request);
    }
    request.then(
      (session) => {
        if (!active) return;
        token.current = null;
        signedIn(session);
        void navigate("/", { replace: true });
      },
      (cause: unknown) => {
        if (!active) return;
        if (import.meta.env.DEV) console.warn("[admin] verify failed", errorCode(cause));
        token.current = null;
        setVerifying(false);
        setError(cause);
      },
    );
    return () => {
      active = false;
    };
  }, [sdk, signedIn, navigate]);

  if (verifying) return <Spinner label={t("signIn.verifying")} />;
  if (state.status === "signed-in") return <Navigate to="/" replace />;

  return (
    <Stack gap={4} className="ncf-auth">
      <h1>{t("signIn.title")}</h1>
      {error ? (
        expiredCodes.has(protocolCode(error) ?? "") ? <Notice tone="warning">{t("signIn.linkExpired")}</Notice> : <AuthError error={error} />
      ) : null}
      <EmailLinkForm />
      <PasskeySignIn />
      <SocialSignIn />
      <Link to="/sign-up">{t("signIn.toSignUp")}</Link>
    </Stack>
  );
}
