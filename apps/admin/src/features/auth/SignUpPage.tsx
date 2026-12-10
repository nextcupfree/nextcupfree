import { Button, Stack, TextField, useLocale, useT, type SocialProvider } from "@nextcupfree/ui";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { errorCode } from "../../shared/errors.ts";
import { AuthError } from "./AuthError.tsx";
import { CheckEmail } from "./CheckEmail.tsx";
import { looksLikeEmail } from "./form.ts";
import { authMessages } from "./messages.ts";
import { SocialSignUp, type SocialStartInput } from "../social/index.ts";

/** `/sign-up` — creates the Business on the free Plan and its Owner after the emailed link is opened. */
export function SignUpPage() {
  const t = useT(authMessages);
  const sdk = useSdk();
  const { locale } = useLocale();
  const [email, setEmail] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  const [emailOptional, setEmailOptional] = useState(false);

  const emailInvalid = emailOptional && email.trim() === "" ? false : !looksLikeEmail(email);
  const nameInvalid = businessName.trim() === "";

  /** Sign-up through a provider: the Business name always, the email only where the provider has none. */
  const prepareSocial = (_provider: SocialProvider, emailRequired: boolean): SocialStartInput | null => {
    setTouched(true);
    setEmailOptional(!emailRequired);
    const typed = email.trim();
    if (nameInvalid) return null;
    if (emailRequired ? !looksLikeEmail(typed) : typed !== "" && !looksLikeEmail(typed)) return null;
    return { intent: "signUp", businessName: businessName.trim(), ...(typed ? { email: typed } : {}), locale };
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    setEmailOptional(false);
    if (!looksLikeEmail(email) || nameInvalid) return;
    setSending(true);
    setError(null);
    try {
      await sdk.auth.signUp({ email: email.trim(), businessName: businessName.trim(), locale });
      setSentTo(email.trim());
    } catch (cause) {
      if (import.meta.env.DEV) console.warn("[admin] sign-up failed", errorCode(cause));
      setError(cause);
    } finally {
      setSending(false);
    }
  };

  return (
    <Stack gap={4} className="ncf-auth">
      <h1>{t("signUp.title")}</h1>
      {sentTo ? (
        <CheckEmail email={sentTo} onAgain={() => setSentTo(null)} />
      ) : (
        <form onSubmit={(event) => void submit(event)} noValidate>
          <Stack gap={3}>
            <p className="ncf-muted">{t("signUp.intro")}</p>
            <TextField
              label={t("signUp.businessName")}
              value={businessName}
              onChange={setBusinessName}
              maxLength={120}
              autoComplete="organization"
              error={touched && nameInvalid ? t("error.required") : undefined}
              required
            />
            <TextField
              label={t("signUp.email")}
              type="email"
              autoComplete="email"
              value={email}
              onChange={setEmail}
              error={touched && emailInvalid ? t("error.email") : undefined}
              required
            />
            {error ? <AuthError error={error} /> : null}
            <Button type="submit" loading={sending} fullWidth>
              {t("signUp.submit")}
            </Button>
            <SocialSignUp prepare={prepareSocial} />
          </Stack>
        </form>
      )}
      <Link to="/sign-in">{t("signUp.toSignIn")}</Link>
    </Stack>
  );
}
