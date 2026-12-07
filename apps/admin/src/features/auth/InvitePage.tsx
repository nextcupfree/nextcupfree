import { Button, Stack, TextField, useT } from "@nextcupfree/ui";
import { useState, type FormEvent } from "react";
import { useParams } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { errorCode } from "../../shared/errors.ts";
import { AuthError } from "./AuthError.tsx";
import { CheckEmail } from "./CheckEmail.tsx";
import { looksLikeEmail } from "./form.ts";
import { authMessages } from "./messages.ts";

/** `/invite/:token` — the invite link from the Owner; the sign-in link then creates the personal account. */
export function InvitePage() {
  const t = useT(authMessages);
  const sdk = useSdk();
  const { token = "" } = useParams();
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  const emailInvalid = !looksLikeEmail(email);
  const nameInvalid = displayName.trim() === "";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (emailInvalid || nameInvalid) return;
    setSending(true);
    setError(null);
    try {
      await sdk.auth.acceptInvite({ token, email: email.trim(), displayName: displayName.trim() });
      setSentTo(email.trim());
    } catch (cause) {
      if (import.meta.env.DEV) console.warn("[admin] invite accept failed", errorCode(cause));
      setError(cause);
    } finally {
      setSending(false);
    }
  };

  return (
    <Stack gap={4} className="ncf-auth">
      <h1>{t("invite.title")}</h1>
      {sentTo ? (
        <CheckEmail email={sentTo} onAgain={() => setSentTo(null)} />
      ) : (
        <form onSubmit={(event) => void submit(event)} noValidate>
          <Stack gap={3}>
            <p className="ncf-muted">{t("invite.intro")}</p>
            <TextField
              label={t("invite.displayName")}
              hint={t("invite.displayNameHint")}
              value={displayName}
              onChange={setDisplayName}
              maxLength={120}
              autoComplete="name"
              error={touched && nameInvalid ? t("error.required") : undefined}
              required
            />
            <TextField
              label={t("invite.email")}
              type="email"
              autoComplete="email"
              value={email}
              onChange={setEmail}
              error={touched && emailInvalid ? t("error.email") : undefined}
              required
            />
            {error ? <AuthError error={error} /> : null}
            <Button type="submit" loading={sending} fullWidth>
              {t("invite.submit")}
            </Button>
          </Stack>
        </form>
      )}
    </Stack>
  );
}
