import { Notice, Stack, useT } from "@nextcupfree/ui";
import { useEffect, useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { describeError, errorCode } from "../../shared/errors.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { setManifestHref } from "./manifest.ts";
import { installMessages } from "./messages.ts";
import { ShareIcon } from "./ShareIcon.tsx";
import "./install.css";

/**
 * iOS browser tab: how to install, with the Install link manifest so the app keeps this guest's cards.
 * On a card page `businessId` asks for the business's name and logo in the manifest (when its plan has branding).
 */
export function InstallPanel({ businessId }: { businessId?: string } = {}) {
  const t = useT(installMessages);
  const sdk = useSdk();
  const [error, setError] = useState<unknown>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    let active = true;
    sdk.guest.createInstallLink(businessId === undefined ? undefined : { businessId }).then(
      (link) => {
        if (!active) return;
        setManifestHref(link.manifestUrl);
        setExpiresAt(Date.parse(link.expiresAt));
      },
      (cause: unknown) => {
        if (!active) return;
        if (import.meta.env.DEV) console.warn("[client/install] install link failed", errorCode(cause));
        setError(cause);
      },
    );
    return () => {
      active = false;
    };
  }, [sdk, businessId, generation]);

  // A new link when the current one expires while the page stays open.
  useEffect(() => {
    if (expiresAt === null) return undefined;
    const timer = setTimeout(() => setGeneration((n) => n + 1), Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [expiresAt]);

  return (
    <Stack gap={3}>
      <h3 className="ncf-install__title">{t("install.title")}</h3>
      <p className="ncf-muted">{t("install.why")}</p>
      <ol className="ncf-install__steps">
        <li>
          {t("install.step1")} <ShareIcon />
        </li>
        <li>{t("install.step2")}</li>
        <li>{t("install.step3")}</li>
      </ol>
      {error ? describeError(error).unavailable ? <Notice>{t("install.linkUnavailable")}</Notice> : <ErrorNotice error={error} onRetry={() => {
        setError(null);
        setGeneration((n) => n + 1);
      }} /> : null}
    </Stack>
  );
}
