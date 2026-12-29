// "Guests we brought back": visits that followed a Broadcast or a Reminder. A visit after a message is not
// proof that the message caused it. Pure functions over the rows of `load-came-back.ts`.
// The rules are described in docs/architecture.md; the server's weekly email must count the same way.
import { dayNumberIn } from "../../shared/day-number.ts";
import { groupBy } from "../../shared/group-by.ts";

const dayMs = 24 * 60 * 60_000;
/** A visit counts this many days after the message. */
export const visitDays = 7;
/** A guest without a Scan for this many days before the message was away. */
export const awayDays = 14;
const visitMs = visitDays * dayMs;
export const awayMs = awayDays * dayMs;

/** The server sends it only to guests who have not come for the days the Owner chose (7 or more). */
const winBack = "reminder.winBack";

/** `kind` and `broadcastId` as in the `notifications` dataset. */
export type Message = { customerId: string; kind: string; broadcastId: string | null; at: number };
export type Scan = { customerId: string; at: number };
/** `amount` in kopecks. */
export type Receipt = { customerId: string; at: number; amount: number };

/** One Broadcast, or all Reminders of one kind. */
export type MessageRow = {
  kind: string;
  broadcastId: string | null;
  sent: number;
  /** Messages followed by a visit. */
  came: number;
  /** Messages to guests who were away. */
  away: number;
  /** Messages to guests who were away, followed by a visit. */
  cameBack: number;
  /** Kopecks on the day of those visits. */
  receipts: number;
  lastSentAt: number;
  /** Some messages are younger than `visitDays`: visits may still come. */
  counting: boolean;
};

/** Totals count each guest once. */
export type CameBack = { rows: MessageRow[]; cameBack: number; away: number; receipts: number };

type Outcome = Message & { away: boolean; visitAt: number | undefined; receipts: number };

function byCustomer<T extends { customerId: string; at: number }>(items: readonly T[]): Map<string, T[]> {
  return new Map(groupBy(items, (item) => item.customerId).map((group) => [group[0]?.customerId ?? "", group.sort((a, b) => a.at - b.at)]));
}

export function countCameBack(
  { messages, scans, receipts }: { messages: readonly Message[]; scans: readonly Scan[]; receipts: readonly Receipt[] },
  { timeZone, now }: { timeZone: string; now: number },
): CameBack {
  const dayOf = dayNumberIn(timeZone);
  const scansOf = byCustomer(scans);
  const receiptsOf = byCustomer(receipts);

  const outcomes: Outcome[] = [];
  for (const [customerId, own] of byCustomer(messages)) {
    const visits = scansOf.get(customerId) ?? [];
    own.forEach((message, i) => {
      const { at, kind } = message;
      const next = own[i + 1]?.at ?? Infinity;
      const lastBefore = visits.findLast((scan) => scan.at < at)?.at ?? -Infinity;
      const away = kind === winBack || at - lastBefore >= awayMs;
      // A visit after two messages belongs to the later one.
      const visitAt = visits.find((scan) => scan.at >= at && scan.at <= at + visitMs && scan.at < next)?.at;
      const onVisitDay = away && visitAt !== undefined ? (receiptsOf.get(customerId) ?? []).filter((r) => dayOf(r.at) === dayOf(visitAt)) : [];
      outcomes.push({ ...message, away, visitAt, receipts: onVisitDay.reduce((sum, r) => sum + r.amount, 0) });
    });
  }

  const isBack = (o: Outcome) => o.away && o.visitAt !== undefined;
  const guests = (list: Outcome[]) => new Set(list.map((o) => o.customerId)).size;
  const rows = groupBy(outcomes, (o) => JSON.stringify([o.kind, o.broadcastId])).map((group): MessageRow => {
    const lastSentAt = group.reduce((latest, o) => Math.max(latest, o.at), 0);
    return {
      kind: group[0]?.kind ?? "",
      broadcastId: group[0]?.broadcastId ?? null,
      sent: group.length,
      came: group.filter((o) => o.visitAt !== undefined).length,
      away: group.filter((o) => o.away).length,
      cameBack: group.filter(isBack).length,
      receipts: group.reduce((sum, o) => sum + o.receipts, 0),
      lastSentAt,
      counting: lastSentAt + visitMs > now,
    };
  });
  return {
    rows: rows.sort((a, b) => b.lastSentAt - a.lastSentAt),
    cameBack: guests(outcomes.filter(isBack)),
    away: guests(outcomes.filter((o) => o.away)),
    receipts: rows.reduce((sum, row) => sum + row.receipts, 0),
  };
}
