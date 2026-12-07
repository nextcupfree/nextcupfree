import { Notice, QrScanner, Stack, useT } from "@nextcupfree/ui";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { installMessages } from "./messages.ts";

/** Register code path of a scanned URL, only for links of this site (`/q/<code>`). */
export function registerCodePath(text: string, origin: string): string | null {
  try {
    const url = new URL(text);
    if (url.origin !== origin) return null;
    return /^\/q\/[A-Za-z0-9]+$/.test(url.pathname) ? url.pathname : null;
  } catch {
    return null;
  }
}

/** `/scan` — QR scanner inside the app (the installed iOS app cannot rely on the system camera, ADR-0008). */
export function ScanRoute() {
  const t = useT(installMessages);
  const navigate = useNavigate();
  const [wrong, setWrong] = useState(false);

  const onResult = (text: string) => {
    const path = registerCodePath(text, window.location.origin);
    if (!path) {
      setWrong(true);
      return;
    }
    void navigate(path, { replace: true });
  };

  return (
    <Stack gap={3}>
      <h1>{t("scanner.title")}</h1>
      <QrScanner onResult={onResult} />
      {wrong ? <Notice tone="warning">{t("scanner.wrongCode")}</Notice> : null}
      <Link to="/">{t("scanner.back")}</Link>
    </Stack>
  );
}
