import { Button, Notice, Stack, useT } from "@nextcupfree/ui";
import { useMemo, useState } from "react";
import { currentPlatformEnv, inAppBrowser, isIos } from "../shared/platform.ts";
import { appMessages } from "./messages.ts";

/** "Open in Safari / Chrome" inside Telegram, VK, Instagram and other in-app browsers. */
export function InAppBrowserBanner() {
  const t = useT(appMessages);
  const env = useMemo(currentPlatformEnv, []);
  const [copied, setCopied] = useState(false);
  if (!inAppBrowser(env)) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Notice tone="warning" title={t(isIos(env) ? "inApp.titleIos" : "inApp.titleAndroid")}>
      <Stack gap={2} align="start">
        <span>{t("inApp.text")}</span>
        <span>{t(isIos(env) ? "inApp.howIos" : "inApp.howAndroid")}</span>
        <Button variant="secondary" onClick={() => void copy()}>
          {t(copied ? "inApp.copied" : "inApp.copy")}
        </Button>
      </Stack>
    </Notice>
  );
}
