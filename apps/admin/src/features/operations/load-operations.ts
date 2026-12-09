// Operation log data: the Operations of a period plus the names to show next to them.
import type { Client } from "@nextcupfree/sdk";
import { listAll } from "../../shared/entities.ts";
import { errorCode } from "../../shared/errors.ts";
import type { CustomerEntity, Operation, QueryFilter, Register, StaffMember } from "../../shared/types.ts";

export const periods = ["-1d", "-7d", "-30d"] as const;
export type Period = (typeof periods)[number];
export const kinds = ["accrual", "welcome", "redemption", "adjustment", "import", "expiry"] as const;
export type Kind = (typeof kinds)[number];

export type OperationFilters = { period: Period; kind: Kind | ""; programId: string };

/** Rows shown at most; the log asks to narrow the filters beyond it. */
export const maxRows = 1000;
/** Customers resolved per `id in [...]` request. */
const markerBatch = 100;

export type OperationLog = {
  /** Newest first. */
  operations: Operation[];
  truncated: boolean;
  markers: Record<string, string>;
  registers: Record<string, string>;
  /** Staff names; empty for a Cashier (they may not list Staff). */
  staff: Record<string, string>;
};

export function operationFilter({ period, kind, programId }: OperationFilters): QueryFilter[] {
  return [
    { field: "createdAt", op: "gte", value: period },
    ...(kind ? [{ field: "kind", op: "eq" as const, value: kind }] : []),
    ...(programId ? [{ field: "programId", op: "eq" as const, value: programId }] : []),
  ];
}

/** Names are best effort: a failed lookup leaves "—" instead of failing the log. */
async function optional<T>(label: string, load: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (import.meta.env.DEV) console.warn(`[admin] operations ${label} failed`, errorCode(error));
    return fallback;
  }
}

async function customerMarkers(sdk: Client, ids: string[]): Promise<Record<string, string>> {
  const markers: Record<string, string> = {};
  for (let i = 0; i < ids.length; i += markerBatch) {
    const chunk = ids.slice(i, i + markerBatch);
    const page = await optional("customers", () => sdk.entities.list("customer", { filter: [{ field: "id", op: "in", value: chunk }], limit: chunk.length }), { items: [] });
    for (const customer of page.items as CustomerEntity[]) markers[customer.id] = customer.marker;
  }
  return markers;
}

export async function loadOperationLog(sdk: Client, filters: OperationFilters, owner: boolean): Promise<OperationLog> {
  // Lists come oldest first and cannot be ordered, so past the cap the newest of the period are the ones missing.
  const [page, registers, staff] = await Promise.all([
    listAll<Operation>(sdk, "operation", { filter: operationFilter(filters), max: maxRows }),
    optional("registers", () => listAll<Register>(sdk, "register"), { items: [], truncated: false }),
    owner ? optional("staff", () => listAll<StaffMember>(sdk, "staff"), { items: [], truncated: false }) : Promise.resolve({ items: [], truncated: false }),
  ]);
  const operations = [...page.items].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const markers = await customerMarkers(sdk, [...new Set(operations.map((o) => o.customerId))]);
  return {
    operations,
    truncated: page.truncated,
    markers,
    registers: Object.fromEntries(registers.items.map((r) => [r.id, r.name])),
    staff: Object.fromEntries(staff.items.map((s) => [s.id, s.displayName])),
  };
}
