// Guest markers of Customers by id, for lists that show who an entry belongs to.
import type { Client } from "@nextcupfree/sdk";
import { errorCode } from "./errors.ts";
import type { CustomerEntity } from "./types.ts";

/** Customers resolved per `id in [...]` request. */
const markerBatch = 100;

/**
 * Markers are best effort: a failed lookup leaves those Customers out (the list shows "—").
 * With `required` it fails instead, so that a missing Customer always means a deleted guest.
 */
export async function customerMarkers(sdk: Client, ids: readonly string[], label: string, { required = false } = {}): Promise<Record<string, string>> {
  const markers: Record<string, string> = {};
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += markerBatch) {
    const chunk = unique.slice(i, i + markerBatch);
    try {
      const page = await sdk.entities.list("customer", { filter: [{ field: "id", op: "in", value: chunk }], limit: chunk.length });
      for (const customer of page.items as CustomerEntity[]) markers[customer.id] = customer.marker;
    } catch (error) {
      if (required) throw error;
      if (import.meta.env.DEV) console.warn(`[admin] ${label} customers failed`, errorCode(error));
    }
  }
  return markers;
}
