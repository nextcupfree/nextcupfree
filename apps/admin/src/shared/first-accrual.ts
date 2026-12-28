// Whether the Business has had an Accrual by its staff: the end of the Quick start.
import type { Client } from "@nextcupfree/sdk";

export async function hasAccrual(sdk: Client): Promise<boolean> {
  const page = await sdk.entities.list("operation", { filter: [{ field: "kind", op: "eq", value: "accrual" }], limit: 1 });
  return page.items.length > 0;
}
