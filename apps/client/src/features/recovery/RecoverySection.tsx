import type { Schemas } from "@nextcupfree/sdk";
import { Button, Card, Notice, SocialButtons, Spinner, Stack, TextField, useLocale, useT } from "@nextcupfree/ui";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { useMeta } from "../../app/meta-context.tsx";
import { useSdk } from "../../app/sdk-context.tsx";
import { providerName, RestoreWithAccount, socialMessages, useStartSocial } from "../social/index.ts";
import { useCardsActions } from "../../shared/cards-store.tsx";
import { describeError, isNoGuest } from "../../shared/errors.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { recoveryMessages } from "./messages.ts";
import { passkeysSupported, recoverWithPasskey, registerPasskey } from "./passkeys.ts";
import { isCancelled } from "./webauthn.ts";
import "./recovery.css";

type Recovery = Schemas["GuestRecovery"];
type Load = { state: "loading" } | { state: "unavailable" } | { state: "ready"; recovery: Recovery | null } | { state: "error"; error: unknown };

/** Settings section: link a passkey or email (optional), or restore cards on a new device. */
export function RecoverySection() {
  const t = useT(recoveryMessages);
  const sdk = useSdk();
  const [load, setLoad] = useState<Load>({ state: "loading" });

  const reload = useCallback(async () => {
    try {
      setLoad({ state: "ready", recovery: await sdk.guest.recovery.get() });
    } catch (error) {
      if (describeError(error).unavailable) setLoad({ state: "unavailable" });
      // No guest on this device yet: nothing to save, restoring is still possible.
      else if (isNoGuest(error)) setLoad({ state: "ready", recovery: null });
      else setLoad({ state: "error", error });
    }
  }, [sdk]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return (
    <section id="recovery">
      <Stack gap={3}>
        <h2>{t("recovery.title")}</h2>
        <p className="ncf-muted">{t("recovery.why")}</p>
        {load.state === "loading" ? <Spinner /> : null}
        {load.state === "unavailable" ? <Notice>{t("recovery.unavailable")}</Notice> : null}
        {load.state === "error" ? <ErrorNotice error={load.error} onRetry={() => void reload()} /> : null}
        {load.state === "ready" ? (
          <>
            {load.recovery ? <SaveCards recovery={load.recovery} onChange={() => void reload()} /> : null}
            <RestoreCards />
          </>
        ) : null}
      </Stack>
    </section>
  );
}

function Methods({ recovery, onChange }: { recovery: Recovery; onChange: () => void }) {
  const t = useT(recoveryMessages);
  if (!recovery.email && recovery.passkeys.length === 0 && recovery.social.length === 0) return <p>{t("recovery.none")}</p>;
  return (
    <ul className="ncf-recovery__methods">
      {recovery.passkeys.length > 0 ? <li>{t("recovery.passkeyCount", { count: recovery.passkeys.length })}</li> : null}
      {recovery.email ? <li>{t("recovery.email", { email: recovery.email })}</li> : null}
      {recovery.social.map((identity) => (
        <LinkedAccount key={identity.provider} provider={identity.provider} onChange={onChange} />
      ))}
    </ul>
  );
}

/** A linked account with «Отвязать». */
function LinkedAccount({ provider, onChange }: { provider: string; onChange: () => void }) {
  const t = useT(socialMessages);
  const { locale } = useLocale();
  const sdk = useSdk();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const unlink = async () => {
    setBusy(true);
    setError(null);
    try {
      await sdk.guest.recovery.social.unlink(provider);
      onChange();
    } catch (cause) {
      setError(cause);
      setBusy(false);
    }
  };
  return (
    <li>
      <Stack direction="row" gap={2} align="center">
        <span>{t("social.linked", { provider: providerName(provider, locale) })}</span>
        <Button variant="ghost" loading={busy} onClick={() => void unlink()}>
          {t("social.unlink")}
        </Button>
      </Stack>
      {error ? <ErrorNotice error={error} /> : null}
    </li>
  );
}

/** Buttons of the enabled providers this guest has not linked yet. */
function LinkMore({ recovery }: { recovery: Recovery }) {
  const t = useT(socialMessages);
  const linked = new Set(recovery.social.map((identity) => identity.provider));
  const providers = (useMeta().meta?.socialProviders ?? []).filter((provider) => !linked.has(provider));
  const { busy, error, start } = useStartSocial("/settings");
  if (providers.length === 0) return null;
  return (
    <Stack gap={2} align="stretch">
      <p className="ncf-muted">{t("social.title")}</p>
      <SocialButtons providers={providers} label={t("social.title")} busy={busy} onSelect={start} />
      {error ? <ErrorNotice error={error} /> : null}
    </Stack>
  );
}

function SaveCards({ recovery, onChange }: { recovery: Recovery; onChange: () => void }) {
  const t = useT(recoveryMessages);
  const sdk = useSdk();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const addPasskey = async () => {
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      await registerPasskey(sdk);
      setDone(true);
      onChange();
    } catch (cause) {
      if (!isCancelled(cause)) setError(cause);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Stack gap={3} align="start">
        <Methods recovery={recovery} onChange={onChange} />
        {passkeysSupported() ? (
          <Button loading={busy} onClick={() => void addPasskey()}>
            {t("recovery.addPasskey")}
          </Button>
        ) : (
          <p className="ncf-muted">{t("recovery.noPasskeys")}</p>
        )}
        {done ? <Notice tone="success">{t("recovery.passkeyAdded")}</Notice> : null}
        {error ? <ErrorNotice error={error} /> : null}
        {recovery.email ? null : <EmailForm submitLabel={t("recovery.linkEmail")} />}
        <LinkMore recovery={recovery} />
      </Stack>
    </Card>
  );
}

function RestoreCards() {
  const t = useT(recoveryMessages);
  const sdk = useSdk();
  const navigate = useNavigate();
  const { dispatch } = useCardsActions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const restore = async () => {
    setBusy(true);
    setError(null);
    try {
      const { cards } = await recoverWithPasskey(sdk);
      dispatch({ type: "loaded", cards });
      void navigate("/", { state: { restored: true } });
    } catch (cause) {
      if (!isCancelled(cause)) setError(cause);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Stack gap={3} align="start">
        <h3 className="ncf-recovery__subtitle">{t("recovery.restoreTitle")}</h3>
        <p className="ncf-muted">{t("recovery.restoreWhy")}</p>
        {passkeysSupported() ? (
          <Button variant="secondary" loading={busy} onClick={() => void restore()}>
            {t("recovery.restorePasskey")}
          </Button>
        ) : null}
        {error ? <ErrorNotice error={error} /> : null}
        <EmailForm submitLabel={t("recovery.restoreEmail")} />
        <RestoreWithAccount />
      </Stack>
    </Card>
  );
}

/** `POST /guest/recovery/email`: links the address to this guest, or mails a recovery link to its owner (always 202). */
function EmailForm({ submitLabel }: { submitLabel: string }) {
  const t = useT(recoveryMessages);
  const sdk = useSdk();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await sdk.guest.recovery.requestEmail({ email: email.trim() });
      setSent(true);
    } catch (cause) {
      setError(cause);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="ncf-recovery__form" onSubmit={(event) => void submit(event)}>
      <Stack gap={2} align="start">
        <TextField label={t("recovery.emailLabel")} type="email" value={email} onChange={setEmail} autoComplete="email" required />
        <Button type="submit" variant="secondary" loading={busy} disabled={email.trim() === ""}>
          {submitLabel}
        </Button>
        {sent ? <Notice tone="success">{t("recovery.emailSent")}</Notice> : null}
        {error ? <ErrorNotice error={error} /> : null}
      </Stack>
    </form>
  );
}
