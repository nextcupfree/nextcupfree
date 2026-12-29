// Rows for the "Guests we brought back" report: one row per message, Scan or receipt with its exact time
// (`id` as a dimension, `min:createdAt` as a measure).
import type { Client } from "@nextcupfree/sdk";
import { rowsSince } from "../../shared/all-rows.ts";
import type { Query } from "../../shared/types.ts";
import { awayMs, type Message, type Receipt, type Scan } from "./came-back.ts";

export const periods = [30, 90] as const;
export type Period = (typeof periods)[number];

export const reminderKinds = ["reminder.almostThere", "reminder.rewardWaiting", "reminder.winBack", "reminder.expiring", "reminder.birthday"] as const;
export type ReminderKind = (typeof reminderKinds)[number];

const dayMs = 24 * 60 * 60_000;

type Rows = { messages: Message[]; scans: Scan[]; receipts: Receipt[] };

const timeOf = (value: unknown) => Date.parse(String(value));

/** `null` when the server cannot return all rows: numbers over a part of them would be wrong. */
export async function loadRows(sdk: Client, { period, now }: { period: Period; now: number }): Promise<Rows | null> {
  const from = now - period * dayMs;
  const load = (query: Query, since = from) => rowsSince(sdk, query, since, now, { oneByOne: true });

  // Two queries: a query has at most three dimensions.
  const broadcasts = await load({
    dataset: "notifications",
    dimensions: ["id", "customerId", "broadcastId"],
    measures: ["min:createdAt"],
    filters: [{ field: "kind", op: "eq", value: "broadcast" }],
  });
  const reminders =
    broadcasts &&
    (await load({
      dataset: "notifications",
      dimensions: ["id", "customerId", "kind"],
      measures: ["min:createdAt"],
      filters: [{ field: "kind", op: "in", value: [...reminderKinds] }],
    }));
  if (!reminders) return null;
  const messages: Message[] = [
    ...broadcasts.map(([, customerId, broadcastId, at]) => ({ customerId: String(customerId), kind: "broadcast", broadcastId: String(broadcastId), at: timeOf(at) })),
    ...reminders.map(([, customerId, kind, at]) => ({ customerId: String(customerId), kind: String(kind), broadcastId: null, at: timeOf(at) })),
  ];
  if (messages.length === 0) return { messages, scans: [], receipts: [] };

  // Earlier Scans show who was away before the first message of the period.
  const scans = await load({ dataset: "scans", dimensions: ["id", "customerId"], measures: ["min:createdAt"] }, from - awayMs);
  const receipts =
    scans &&
    (await load({
      dataset: "operations",
      dimensions: ["id", "customerId"],
      measures: ["min:createdAt", "sum:receiptAmount"],
      filters: [
        { field: "kind", op: "eq", value: "accrual" },
        { field: "receiptAmount", op: "exists" },
      ],
    }));
  if (!receipts) return null;
  return {
    messages,
    scans: scans.map(([, customerId, at]) => ({ customerId: String(customerId), at: timeOf(at) })),
    receipts: receipts.map(([, customerId, at, amount]) => ({ customerId: String(customerId), at: timeOf(at), amount: Number(amount) })),
  };
}
