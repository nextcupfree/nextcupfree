import { Button, QrCode, Spinner, Stack, useT } from "@nextcupfree/ui";
import { useCallback, useEffect, useState } from "react";
import { useSdk } from "../app/sdk-context.tsx";
import { ErrorNotice } from "./ErrorNotice.tsx";
import { sharedMessages } from "./messages.ts";

/** Fetch a new code this long before the current one expires. */
export const guestCodeRefreshLeadMs = 10_000;

type Code = { code: string; expiresAt: string };

/** "Show my code": the Guest code QR the cashier can scan as a fallback (lives 5 minutes, refreshed on screen). */
export function GuestCodeButton() {
  const t = useT(sharedMessages);
  const sdk = useSdk();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState<Code | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    try {
      setError(null);
      setCode(await sdk.guest.code());
    } catch (cause) {
      setError(cause);
    }
  }, [sdk]);

  useEffect(() => {
    if (!open) return undefined;
    void load();
    return undefined;
  }, [open, load]);

  useEffect(() => {
    if (!open || !code) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    const refreshIn = Math.max(0, Date.parse(code.expiresAt) - Date.now() - guestCodeRefreshLeadMs);
    const refresh = setTimeout(() => void load(), refreshIn);
    return () => {
      clearInterval(timer);
      clearTimeout(refresh);
    };
  }, [open, code, load]);

  if (!open) {
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t("guestCode.show")}
      </Button>
    );
  }

  const seconds = code ? Math.max(0, Math.round((Date.parse(code.expiresAt) - guestCodeRefreshLeadMs - now) / 1000)) : 0;
  return (
    <Stack gap={2} align="center">
      {error ? <ErrorNotice error={error} onRetry={() => void load()} /> : null}
      {!error && !code ? <Spinner /> : null}
      {code ? (
        <>
          <QrCode value={code.code} label={t("guestCode.label")} size={220} />
          <p className="ncf-muted">{t("guestCode.hint", { seconds })}</p>
        </>
      ) : null}
      <Button variant="ghost" onClick={() => setOpen(false)}>
        {t("guestCode.hide")}
      </Button>
    </Stack>
  );
}
