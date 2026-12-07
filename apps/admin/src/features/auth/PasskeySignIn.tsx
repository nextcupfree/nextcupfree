import { Button, Notice, useT } from "@nextcupfree/ui";
import { useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSession } from "../../app/session.tsx";
import { protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { passkeysSupported, signInWithPasskey } from "../../shared/passkeys.ts";
import { isCancelled } from "../../shared/webauthn.ts";
import { authMessages } from "./messages.ts";

/** "Sign in with a passkey"; hidden where the browser has no WebAuthn. */
export function PasskeySignIn() {
  const t = useT(authMessages);
  const sdk = useSdk();
  const { signedIn } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (!passkeysSupported()) return null;

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      signedIn(await signInWithPasskey(sdk));
    } catch (cause) {
      if (isCancelled(cause)) return;
      if (import.meta.env.DEV) console.warn("[admin] passkey sign-in failed", errorCode(cause));
      setError(cause);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="secondary" loading={busy} fullWidth onClick={() => void run()}>
        {t("signIn.passkey")}
      </Button>
      {error ? <PasskeyError error={error} /> : null}
    </>
  );
}

function PasskeyError({ error }: { error: unknown }) {
  const t = useT(authMessages);
  const code = protocolCode(error);
  if (code === "NOT_IMPLEMENTED") return <Notice tone="info">{t("signIn.passkeyUnavailable")}</Notice>;
  if (code === "UNAUTHENTICATED") return <Notice tone="error">{t("signIn.passkeyUnknown")}</Notice>;
  return <ErrorNotice error={error} />;
}
