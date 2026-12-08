import { useT } from "@nextcupfree/ui";
import type { BroadcastStatus } from "../../shared/types.ts";
import { broadcastsMessages } from "./messages.ts";

/** Broadcast status as a small colored label. */
export function StatusBadge({ status }: { status: BroadcastStatus }) {
  const t = useT(broadcastsMessages);
  return <span className={`ncf-broadcast-status ncf-broadcast-status--${status}`}>{t(`status.${status}`)}</span>;
}
