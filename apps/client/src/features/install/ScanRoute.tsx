import { Notice, QrScanner, Stack, useT } from "@nextcupfree/ui";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { installMessages } from "./messages.ts";

/** Page of a scanned URL, only for links of this site: a Register code (`/q/<code>`) or a Bag code (`/bag?code=<code>`). */
export function scannedPath(text: string, origin: string): string | null {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  if (/^\/q\/[A-Za-z0-9]+$/.test(url.pathname)) return url.pathname;
  const bagCode = url.pathname === "/bag" ? url.searchParams.get("code") : null;
  return bagCode ? `/bag?code=${encodeURIComponent(bagCode)}` : null;
}

/** Business whose card opened the scanner, from the router state; null when opened elsewhere. */
function originBusinessId(state: unknown): string | null {
  if (typeof state !== "object" || state === null) return null;
  const { businessId } = state as { businessId?: unknown };
  return typeof businessId === "string" && businessId !== "" ? businessId : null;
}

/** `/scan` — QR scanner inside the app (the installed iOS app cannot rely on the system camera, ADR-0008). */
export function ScanRoute() {
  const t = useT(installMessages);
  const navigate = useNavigate();
  const businessId = originBusinessId(useLocation().state);
  const [wrong, setWrong] = useState(false);

  const onResult = (text: string) => {
    const path = scannedPath(text, window.location.origin);
    if (!path) {
      // Never the text itself: it may hold a one-time code.
      if (import.meta.env.DEV) console.warn("[client/install] scanned QR code refused");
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
      {businessId ? (
        <Link to={`/cards/${encodeURIComponent(businessId)}`}>{t("scanner.backToCard")}</Link>
      ) : (
        <Link to="/">{t("scanner.back")}</Link>
      )}
    </Stack>
  );
}
