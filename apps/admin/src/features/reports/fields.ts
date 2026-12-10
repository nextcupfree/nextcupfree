// Fields the report builder offers per dataset. Mirrors the dataset table of docs/protocol.md
// («Язык отчётов»); the builder E2E against the mock catches drift.
import type { NameKind } from "./names.ts";

export const datasets = ["customers", "operations", "scans", "redemptions", "notifications"] as const;
export type Dataset = (typeof datasets)[number];

export type FieldKind = "enum" | "id" | "text" | "number" | "boolean";

export type FieldSpec = {
  name: string;
  kind: FieldKind;
  /** Values of an `enum` field. */
  values?: readonly string[];
  /** Entities an `id` field points to. */
  ids?: NameKind;
  /** Offered as a breakdown (a categorical field). */
  breakdown: boolean;
};

const operationKinds = ["accrual", "welcome", "redemption", "adjustment", "import", "expiry", "referral", "tier", "happyHour", "birthday", "survey", "partner"] as const;
const redemptionStatuses = ["pending", "confirmed", "cancelled", "expired"] as const;
const notificationKinds = [
  "redemption.confirm",
  "broadcast",
  "reminder.almostThere",
  "reminder.rewardWaiting",
  "reminder.winBack",
  "reminder.expiring",
  "referral.rewarded",
  "reminder.birthday",
] as const;

const id = (name: string, ids: NameKind): FieldSpec => ({ name, kind: "id", ids, breakdown: true });
const counter: FieldSpec = { name: "counter", kind: "text", breakdown: true };

/** Builder fields per dataset, in the order of the protocol table. */
export const datasetFields: Record<Dataset, readonly FieldSpec[]> = {
  customers: [
    { name: "pushReady", kind: "boolean", breakdown: true },
    { name: "marketingConsent", kind: "boolean", breakdown: true },
  ],
  operations: [
    { name: "kind", kind: "enum", values: operationKinds, breakdown: true },
    counter,
    id("programId", "program"),
    id("locationId", "location"),
    id("registerId", "register"),
    id("staffId", "staff"),
    { name: "amount", kind: "number", breakdown: false },
  ],
  scans: [id("locationId", "location"), id("registerId", "register")],
  redemptions: [
    { name: "status", kind: "enum", values: redemptionStatuses, breakdown: true },
    counter,
    id("programId", "program"),
    id("locationId", "location"),
    id("registerId", "register"),
    id("staffId", "staff"),
    { name: "cost", kind: "number", breakdown: false },
  ],
  notifications: [{ name: "kind", kind: "enum", values: notificationKinds, breakdown: true }],
};

/** Measures per dataset: `count`, distinct guests where rows have a Customer, sums of numbers. */
export const datasetMeasures: Record<Dataset, readonly string[]> = {
  customers: ["count"],
  operations: ["count", "countDistinct:customerId", "sum:amount"],
  scans: ["count", "countDistinct:customerId"],
  redemptions: ["count", "countDistinct:customerId", "sum:cost"],
  notifications: ["count", "countDistinct:customerId"],
};

export function isDataset(value: unknown): value is Dataset {
  return typeof value === "string" && (datasets as readonly string[]).includes(value);
}
