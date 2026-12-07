// Mirrors apps/client/src/app/UpdateBanner.tsx; keep behavior in sync.
import { Button, Notice, Stack, useT } from "@nextcupfree/ui";
import { useMeta } from "./meta-context.tsx";
import { appMessages } from "./messages.ts";

/** "Update available" when the server no longer supports this build's protocol version. */
export function UpdateBanner() {
  const t = useT(appMessages);
  const { supported } = useMeta();
  if (supported) return null;
  return (
    <Notice tone="warning">
      <Stack direction="row" gap={2} align="center" justify="between" wrap>
        <span>{t("update.text")}</span>
        <Button variant="secondary" onClick={() => window.location.reload()}>
          {t("update.reload")}
        </Button>
      </Stack>
    </Notice>
  );
}
