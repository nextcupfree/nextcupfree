import { Button, Stack, TextField, useT } from "@nextcupfree/ui";
import { useState, type FormEvent } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { errorCode } from "../../shared/errors.ts";
import { AuthError } from "./AuthError.tsx";
import { CheckEmail } from "./CheckEmail.tsx";
import { looksLikeEmail } from "./form.ts";
import { authMessages } from "./messages.ts";

/** `POST /auth/email-link`: always "check your email" on success, whether the account exists or not. */
export function EmailLinkForm() {
  const t = useT(authMessages);
  const sdk = useSdk();
  const [email, setEmail] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!looksLikeEmail(email)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setSending(true);
    setError(null);
    try {
      await sdk.auth.emailLink({ email: email.trim() });
      setSentTo(email.trim());
    } catch (cause) {
      if (import.meta.env.DEV) console.warn("[admin] email link failed", errorCode(cause));
      setError(cause);
    } finally {
      setSending(false);
    }
  };

  if (sentTo) return <CheckEmail email={sentTo} onAgain={() => setSentTo(null)} />;
  return (
    <form onSubmit={(event) => void submit(event)} noValidate>
      <Stack gap={3}>
        <TextField
          label={t("signIn.email")}
          type="email"
          autoComplete="email"
          value={email}
          onChange={setEmail}
          error={invalid ? t("error.email") : undefined}
          required
        />
        {error ? <AuthError error={error} /> : null}
        <Button type="submit" loading={sending} fullWidth>
          {t("signIn.send")}
        </Button>
      </Stack>
    </form>
  );
}
