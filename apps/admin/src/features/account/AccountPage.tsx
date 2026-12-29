import { Button, Card, LanguageSwitcher, Notice, Stack, TextField, useT } from "@nextcupfree/ui";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSession, useSignedIn } from "../../app/session.tsx";
import { protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { addPasskey, passkeysSupported } from "../../shared/passkeys.ts";
import { isCancelled } from "../../shared/webauthn.ts";
import { accountMessages } from "./messages.ts";
import { LinkedAccounts } from "../social/index.ts";
import { WeeklyEmailSwitch } from "../weekly-email/index.ts";

/** `/account` — who is signed in, passkeys, linked accounts, the weekly email, language, sign-out. */
export function AccountPage() {
  const t = useT(accountMessages);
  const navigate = useNavigate();
  const { staff, business } = useSignedIn();
  const { signOut } = useSession();
  const [leaving, setLeaving] = useState(false);

  const leave = async () => {
    setLeaving(true);
    await signOut();
    void navigate("/sign-in", { replace: true });
  };

  return (
    <Stack gap={4}>
      <h1>{t("account.title")}</h1>
      <Card>
        <Stack gap={1}>
          <strong>{staff.displayName}</strong>
          <span className="ncf-muted">
            {t(staff.role === "owner" ? "account.role.owner" : "account.role.cashier")}
            {staff.email ? ` · ${staff.email}` : ""}
          </span>
          <span className="ncf-muted">{t("account.business", { name: business.name })}</span>
        </Stack>
      </Card>
      <PasskeySection />
      <LinkedAccounts />
      <WeeklyEmailSwitch />
      <LanguageSwitcher />
      <div>
        <Button variant="secondary" loading={leaving} onClick={() => void leave()}>
          {t("signOut")}
        </Button>
      </div>
    </Stack>
  );
}

function PasskeySection() {
  const t = useT(accountMessages);
  const sdk = useSdk();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const add = async () => {
    setBusy(true);
    setError(null);
    setAdded(false);
    try {
      await addPasskey(sdk, name.trim() || undefined);
      setAdded(true);
      setName("");
    } catch (cause) {
      if (isCancelled(cause)) return;
      if (import.meta.env.DEV) console.warn("[admin] passkey register failed", errorCode(cause));
      setError(cause);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Stack gap={3}>
        <h2>{t("passkey.title")}</h2>
        <p className="ncf-muted">{t("passkey.text")}</p>
        {passkeysSupported() ? (
          <>
            <TextField label={t("passkey.name")} hint={t("passkey.nameHint")} value={name} onChange={setName} maxLength={64} />
            <div>
              <Button loading={busy} onClick={() => void add()}>
                {t("passkey.add")}
              </Button>
            </div>
          </>
        ) : (
          <Notice tone="info">{t("passkey.unsupported")}</Notice>
        )}
        {added ? <Notice tone="success">{t("passkey.added")}</Notice> : null}
        {error ? protocolCode(error) === "NOT_IMPLEMENTED" ? <Notice tone="info">{t("passkey.unavailable")}</Notice> : <ErrorNotice error={error} /> : null}
      </Stack>
    </Card>
  );
}
