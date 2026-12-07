import { Button, useT } from "@nextcupfree/ui";
import { useSyncExternalStore } from "react";
import { installPromptAvailable, showInstallPrompt, subscribeInstallPrompt } from "./install-prompt.ts";
import { installMessages } from "./messages.ts";

/** Shown only when the browser offers installation (Android Chrome, desktop). */
export function InstallAppButton() {
  const t = useT(installMessages);
  const available = useSyncExternalStore(subscribeInstallPrompt, installPromptAvailable, () => false);
  if (!available) return null;
  return (
    <Button variant="secondary" onClick={() => void showInstallPrompt()}>
      {t("install.appButton")}
    </Button>
  );
}
