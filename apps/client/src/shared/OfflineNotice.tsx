import { Button, coreMessages, Notice, Stack, useFormatters, useT } from "@nextcupfree/ui";
import { useCards, useCardsActions } from "./cards-store.tsx";
import { sharedMessages } from "./messages.ts";

/** Says that the balances on the screen are not confirmed now; `updatedAt` (ms) is when they were. */
export function OfflineNotice({ updatedAt }: { updatedAt: number | undefined }) {
  const t = useT(sharedMessages);
  const tCore = useT(coreMessages);
  const { formatDate } = useFormatters();
  const { stale } = useCards();
  const { refresh } = useCardsActions();
  if (!stale || updatedAt === undefined) return null;
  return (
    <Notice tone="warning">
      <Stack gap={2} align="start">
        <span>{t("offline.balance", { time: formatDate(updatedAt, "dateTime") })}</span>
        <span>{t("offline.needed")}</span>
        <Button variant="secondary" onClick={() => void refresh()}>
          {tCore("action.retry")}
        </Button>
      </Stack>
    </Notice>
  );
}
