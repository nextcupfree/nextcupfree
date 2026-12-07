import { Button, Card, Notice, QrCode, Stack, useFormatters, useT } from "@nextcupfree/ui";
import { useId, useRef, useState, type FormEvent } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { LocationScope, scopeBody } from "../../shared/LocationScope.tsx";
import type { Location, StaffInvite, StaffRole } from "../../shared/types.ts";
import { staffMessages } from "./messages.ts";

/** One-time invite link for a Cashier (or another Owner). The link lives only in this component's state. */
export function InviteForm({ locations }: { locations: Location[] }) {
  const t = useT(staffMessages);
  const sdk = useSdk();
  const roleName = useId();
  const [role, setRole] = useState<StaffRole>("cashier");
  const [scope, setScope] = useState<string[] | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [invite, setInvite] = useState<StaffInvite | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (role === "cashier" && scope?.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      setInvite(await sdk.commands.staffInvite({ role, ...(role === "cashier" ? scopeBody(scope) : {}) }));
    } catch (cause) {
      if (import.meta.env.DEV) console.warn("[admin] staff action failed", errorCode(cause));
      setError(cause);
    } finally {
      setBusy(false);
    }
  };

  if (invite) return <InviteResult invite={invite} onAnother={() => setInvite(null)} />;

  return (
    <Card>
      <form onSubmit={(event) => void submit(event)} noValidate aria-label={t("invite.title")}>
        <Stack gap={3}>
          <h2>{t("invite.title")}</h2>
          <fieldset className="ncf-scope">
            <legend className="ncf-field__label">{t("invite.role")}</legend>
            {(["cashier", "owner"] as const).map((value) => (
              <label key={value} className="ncf-scope__option">
                <input type="radio" name={roleName} checked={role === value} onChange={() => setRole(value)} />
                {t(value === "cashier" ? "role.cashier" : "role.owner")}
              </label>
            ))}
          </fieldset>
          {role === "cashier" ? <LocationScope legend={t("invite.locations")} locations={locations} value={scope} onChange={setScope} /> : null}
          {error ? <ErrorNotice error={error} /> : null}
          <div>
            <Button type="submit" loading={busy}>
              {t("invite.create")}
            </Button>
          </div>
        </Stack>
      </form>
    </Card>
  );
}

function InviteResult({ invite, onAnother }: { invite: StaffInvite; onAnother: () => void }) {
  const t = useT(staffMessages);
  const { formatDate } = useFormatters();
  const input = useRef<HTMLInputElement>(null);
  const [copy, setCopy] = useState<"done" | "failed" | null>(null);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(invite.inviteUrl);
      setCopy("done");
    } catch {
      input.current?.select();
      setCopy("failed");
    }
  };

  return (
    <Card>
      <section aria-label={t("invite.ready")}>
        <Stack gap={3}>
          <h2>{t("invite.ready")}</h2>
          <p className="ncf-muted">{t("invite.hint")}</p>
          <Stack direction="row" gap={2} align="end" wrap>
            <label className="ncf-field ncf-invite__link">
              <span className="ncf-field__label">{t("invite.link")}</span>
              <input ref={input} className="ncf-input" readOnly value={invite.inviteUrl} onFocus={(event) => event.currentTarget.select()} />
            </label>
            <Button variant="secondary" onClick={() => void copyLink()}>
              {t("invite.copy")}
            </Button>
          </Stack>
          {copy === "done" ? <Notice tone="success">{t("invite.copied")}</Notice> : null}
          {copy === "failed" ? <Notice tone="warning">{t("invite.copyFailed")}</Notice> : null}
          <QrCode value={invite.inviteUrl} label={t("invite.qr")} size={240} />
          <p>{t("invite.expires", { date: formatDate(invite.expiresAt) })}</p>
          <div>
            <Button variant="ghost" onClick={onAnother}>
              {t("invite.another")}
            </Button>
          </div>
        </Stack>
      </section>
    </Card>
  );
}
