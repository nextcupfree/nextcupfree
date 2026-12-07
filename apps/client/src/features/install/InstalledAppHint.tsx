import { Button, Notice, Stack, useT } from "@nextcupfree/ui";
import { useMemo, useState } from "react";
import { currentPlatformEnv, isIos, type PlatformEnv } from "../../shared/platform.ts";
import { installMessages } from "./messages.ts";

export const installedHintKey = "ncf.hint.installed";

function dismissedBefore(): boolean {
  try {
    return localStorage.getItem(installedHintKey) === "1";
  } catch {
    return false;
  }
}

/**
 * iOS Safari after a Scan: the system camera always opens Safari, so a guest who
 * installed the app should scan from inside it (ADR-0008, p. 3).
 */
export function InstalledAppHint({ env: fixedEnv }: { env?: PlatformEnv }) {
  const t = useT(installMessages);
  const env = useMemo(() => fixedEnv ?? currentPlatformEnv(), [fixedEnv]);
  const [dismissed, setDismissed] = useState(dismissedBefore);
  if (dismissed || !isIos(env) || env.standalone) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(installedHintKey, "1");
    } catch {
      // Storage unavailable: hide for this page only.
    }
  };

  return (
    <Notice>
      <Stack gap={2} align="start">
        <span>{t("install.hint")}</span>
        <Button variant="ghost" onClick={dismiss}>
          {t("install.hintDismiss")}
        </Button>
      </Stack>
    </Notice>
  );
}
