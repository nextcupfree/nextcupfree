import { Button, Card, Notice, QrScanner, Stack, TextField, useT } from "@nextcupfree/ui";
import { useRef, useState, type FormEvent } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import type { CustomerEntity } from "../../shared/types.ts";
import { guestCodeMessages } from "./messages.ts";

const notFoundCodes = new Set(["NOT_FOUND", "VALIDATION_FAILED"]);

export type GuestCodeLookupProps = {
  registerId: string;
  /** The Customer of the code (created like a first scan if the guest is new to this Business). */
  onFound: (customer: CustomerEntity) => void;
  onClose: () => void;
};

/** Fallback way to find a Customer: the Guest code QR from the guest's screen, by camera or by hand. */
export function GuestCodeLookup({ registerId, onFound, onClose }: GuestCodeLookupProps) {
  const t = useT(guestCodeMessages);
  const sdk = useSdk();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [cameraFailed, setCameraFailed] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const manual = useRef<HTMLDivElement>(null);

  const lookup = async (raw: string) => {
    const guestCode = raw.trim();
    if (guestCode === "") {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setBusy(true);
    setError(null);
    try {
      onFound(await sdk.registers.lookup(registerId, { guestCode }));
    } catch (cause) {
      if (import.meta.env.DEV) console.warn("[admin] lookup failed", errorCode(cause));
      setError(cause);
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void lookup(code);
  };

  const cameraError = () => {
    setCameraFailed(true);
    manual.current?.querySelector("input")?.focus();
  };

  return (
    <Card role="region" aria-label={t("guestCode.title")}>
      <Stack gap={3}>
        <Stack direction="row" justify="between" align="center">
          <h2>{t("guestCode.title")}</h2>
          <Button variant="ghost" onClick={onClose}>
            {t("guestCode.close")}
          </Button>
        </Stack>
        <p className="ncf-muted">{t("guestCode.hint")}</p>
        <p className="ncf-muted">{t("guestCode.wallet")}</p>
        {cameraFailed ? <Notice tone="info">{t("guestCode.camera")}</Notice> : <QrScanner paused={busy} onResult={(text) => void lookup(text)} onError={cameraError} />}
        <form onSubmit={submit} noValidate>
          <Stack direction="row" gap={2} align="end" wrap>
            <div ref={manual} className="ncf-guest-code__field">
              <TextField
                label={t("guestCode.manual")}
                value={code}
                onChange={setCode}
                autoComplete="off"
                maxLength={64}
                error={invalid ? t("guestCode.required") : undefined}
              />
            </div>
            <Button type="submit" loading={busy}>
              {t("guestCode.find")}
            </Button>
          </Stack>
        </form>
        {error ? notFoundCodes.has(protocolCode(error) ?? "") ? <Notice tone="warning">{t("guestCode.notFound")}</Notice> : <ErrorNotice error={error} /> : null}
      </Stack>
    </Card>
  );
}
